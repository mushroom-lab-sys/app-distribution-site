import { env } from 'cloudflare:workers';
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import app from '../src/index';

export const TEAM_DOMAIN = 'test-team.cloudflareaccess.com';
export const AUD = 'test-aud';
export const ADMIN = 'admin@example.com';
export const TURNSTILE_OK = 'ok-token';

/** Worker(Hono アプリ)にリクエストを送る */
export function request(path: string, init: RequestInit & { json?: unknown; ip?: string; jwt?: string } = {}) {
  const { json, ip, jwt, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (json !== undefined) headers.set('Content-Type', 'application/json');
  if (ip) headers.set('CF-Connecting-IP', ip);
  if (jwt) headers.set('Cf-Access-Jwt-Assertion', jwt);
  return app.request(path, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body }, env);
}

/* ---------- Cloudflare Access の JWT ---------- */

const KID = 'test-key';
const keys = generateKeyPair('RS256', { extractable: true });
const otherKeys = generateKeyPair('RS256', { extractable: true });

export async function publicJwks(): Promise<{ keys: JWK[] }> {
  const jwk = await exportJWK((await keys).publicKey);
  return { keys: [{ ...jwk, kid: KID, alg: 'RS256', use: 'sig' }] };
}

interface JwtOptions {
  email?: string;
  aud?: string;
  iss?: string;
  expiresIn?: string | number;
  /** 公開されていない別の鍵で署名する(偽造JWT) */
  forged?: boolean;
}

export async function makeJwt(opts: JwtOptions = {}): Promise<string> {
  const { privateKey } = await (opts.forged ? otherKeys : keys);
  return new SignJWT({ email: opts.email ?? ADMIN })
    .setProtectedHeader({ alg: 'RS256', kid: KID })
    .setIssuer(opts.iss ?? `https://${TEAM_DOMAIN}`)
    .setAudience(opts.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? '5m')
    .sign(privateKey);
}

/* ---------- テストデータ ---------- */

export async function resetDb(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM downloads'),
    env.DB.prepare('DELETE FROM comments'),
    env.DB.prepare('DELETE FROM apps'),
    env.DB.prepare(
      `INSERT INTO apps (id, slug, name, tagline, features, usage_steps, version, download_url, repo_url, is_published, updated_at)
       VALUES (1, 'zip-tool', 'Zipファイル化アプリ', 'フォルダをZipに', '["速い","簡単"]', '["展開する"]', 'v1.0.0',
               'https://github.com/u/zip/releases/latest', 'https://github.com/u/zip', 1, '2026-01-02 00:00:00')`,
    ),
    env.DB.prepare(
      `INSERT INTO apps (id, slug, name, is_published, updated_at)
       VALUES (2, 'draft-app', '下書きアプリ', 0, '2026-01-03 00:00:00')`,
    ),
  ]);
}

export async function insertComment(values: {
  appId?: number;
  type?: string;
  body?: string;
  status?: string;
  reply?: string | null;
}): Promise<number> {
  const r = await env.DB.prepare('INSERT INTO comments (app_id, type, body, status, reply, ip_hash) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(values.appId ?? 1, values.type ?? 'impression', values.body ?? 'こんにちは', values.status ?? 'visible', values.reply ?? null, 'seed')
    .run();
  return r.meta.last_row_id;
}
