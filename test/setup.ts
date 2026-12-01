import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, vi } from 'vitest';
import { TEAM_DOMAIN, TURNSTILE_OK, publicJwks, resetDb } from './helpers';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// 外部への通信(Turnstile の検証・Access の公開鍵取得)はテストでは偽物に差し替える
const realFetch = globalThis.fetch;

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      const form = init?.body as FormData;
      const success = form.get('secret') === env.TURNSTILE_SECRET_KEY && form.get('response') === TURNSTILE_OK;
      return Response.json({ success });
    }
    if (url === `https://${TEAM_DOMAIN}/cdn-cgi/access/certs`) {
      return Response.json(await publicJwks());
    }
    return realFetch(input, init);
  });
  await resetDb();
});
