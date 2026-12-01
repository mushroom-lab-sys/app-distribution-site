import { createMiddleware } from 'hono/factory';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { Env } from '../types';

/**
 * 管理APIの認証。
 * 本番では /admin* と /api/admin* を Cloudflare Access で保護する。
 * Access が付ける Cf-Access-Jwt-Assertion(JWT)の署名・発行者・AUD・有効期限を検証し、
 * JWT 内のメールアドレスを ADMIN_EMAIL と照合する。
 * (Cf-Access-Authenticated-User-Email ヘッダーは偽装できるので信用しない)
 */

// 公開鍵セットはチームドメインごとに使い回す(jose が取得結果をキャッシュする)
const jwksCache = new Map<string, JWTVerifyGetKey>();

function getJwks(teamDomain: string): JWTVerifyGetKey {
  let jwks = jwksCache.get(teamDomain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksCache.set(teamDomain, jwks);
  }
  return jwks;
}

/** "https://xxx.cloudflareaccess.com/" のような入力も受け付けてホスト名だけにする */
export function normalizeTeamDomain(v: string): string {
  return v.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
}

function adminEmails(v: string): string[] {
  return v
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** JWT を検証し、管理者ならメールアドレスを返す。だめなら null */
export async function verifyAdminJwt(token: string, env: Env): Promise<string | null> {
  const teamDomain = normalizeTeamDomain(env.ACCESS_TEAM_DOMAIN ?? '');
  const aud = (env.ACCESS_AUD ?? '').trim();
  const admins = adminEmails(env.ADMIN_EMAIL ?? '');
  // 設定が欠けているときは通さない(fail closed)
  if (!token || !teamDomain || !aud || admins.length === 0) return null;

  try {
    const { payload } = await jwtVerify(token, getJwks(teamDomain), {
      issuer: `https://${teamDomain}`,
      audience: aud,
      algorithms: ['RS256'],
    });
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    return email && admins.includes(email) ? email : null;
  } catch {
    return null;
  }
}

export const requireAdmin = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (c.env.ADMIN_DEV_BYPASS === 'true') {
    await next();
    return;
  }

  const email = await verifyAdminJwt(c.req.header('Cf-Access-Jwt-Assertion') ?? '', c.env);
  if (!email) return c.json({ error: 'forbidden' }, 403);
  await next();
});
