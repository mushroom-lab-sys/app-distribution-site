import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import app from '../src/index';
import { normalizeTeamDomain } from '../src/lib/auth';
import { makeJwt, request } from './helpers';

const status = async (jwt?: string) => (await request('/api/admin/apps', { jwt })).status;

describe('管理APIの認証(Cloudflare Access JWT)', () => {
  it('正しいJWTなら通る', async () => {
    expect(await status(await makeJwt())).toBe(200);
  });

  it('メールアドレスの大文字小文字は区別しない', async () => {
    expect(await status(await makeJwt({ email: 'Admin@Example.com' }))).toBe(200);
  });

  it('JWTがなければ 403', async () => {
    expect(await status()).toBe(403);
  });

  it('メールアドレスのヘッダーだけでは通らない(偽装対策)', async () => {
    const res = await request('/api/admin/apps', { headers: { 'Cf-Access-Authenticated-User-Email': 'admin@example.com' } });
    expect(res.status).toBe(403);
  });

  it('管理者以外のメールアドレスは 403', async () => {
    expect(await status(await makeJwt({ email: 'someone@example.com' }))).toBe(403);
  });

  it('AUD・発行者が違う、期限切れ、署名が不正なら 403', async () => {
    expect(await status(await makeJwt({ aud: 'other-aud' }))).toBe(403);
    expect(await status(await makeJwt({ iss: 'https://evil.cloudflareaccess.com' }))).toBe(403);
    expect(await status(await makeJwt({ expiresIn: Math.floor(Date.now() / 1000) - 3600 }))).toBe(403);
    expect(await status(await makeJwt({ forged: true }))).toBe(403);
    expect(await status('not-a-jwt')).toBe(403);
  });

  it('設定が欠けていたら正しいJWTでも通さない', async () => {
    const jwt = await makeJwt();
    const headers = { 'Cf-Access-Jwt-Assertion': jwt };
    for (const key of ['ADMIN_EMAIL', 'ACCESS_TEAM_DOMAIN', 'ACCESS_AUD'] as const) {
      const res = await app.request('/api/admin/apps', { headers }, { ...env, [key]: '' });
      expect(res.status, key).toBe(403);
    }
  });

  it('ADMIN_EMAIL はカンマ区切りで複数指定できる', async () => {
    const jwt = await makeJwt({ email: 'second@example.com' });
    const res = await app.request(
      '/api/admin/apps',
      { headers: { 'Cf-Access-Jwt-Assertion': jwt } },
      { ...env, ADMIN_EMAIL: 'admin@example.com, second@example.com' },
    );
    expect(res.status).toBe(200);
  });

  it('ADMIN_DEV_BYPASS=true のときだけ認証をスキップする', async () => {
    expect((await app.request('/api/admin/apps', {}, { ...env, ADMIN_DEV_BYPASS: 'true' })).status).toBe(200);
    expect((await app.request('/api/admin/apps', {}, { ...env, ADMIN_DEV_BYPASS: '1' })).status).toBe(403);
  });

  it('チームドメインは https:// や末尾の / を付けても動く', () => {
    expect(normalizeTeamDomain(' https://team.cloudflareaccess.com/ ')).toBe('team.cloudflareaccess.com');
  });
});
