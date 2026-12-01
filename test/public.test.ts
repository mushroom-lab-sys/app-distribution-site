import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { TURNSTILE_OK, insertComment, request } from './helpers';

describe('GET /api/config', () => {
  it('Turnstile のサイトキーだけを返す', async () => {
    const res = await request('/api/config');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ turnstileSiteKey: env.TURNSTILE_SITE_KEY });
  });
});

describe('GET /api/apps', () => {
  it('公開中のアプリだけを返す', async () => {
    const { apps } = await (await request('/api/apps')).json<{ apps: { slug: string }[] }>();
    expect(apps.map((a) => a.slug)).toEqual(['zip-tool']);
  });
});

describe('GET /api/apps/:slug', () => {
  it('詳細を返し、JSON配列の列は配列に変換する', async () => {
    const res = await request('/api/apps/zip-tool');
    expect(res.status).toBe(200);
    const { app } = await res.json<{ app: Record<string, unknown> }>();
    expect(app).toMatchObject({ slug: 'zip-tool', name: 'Zipファイル化アプリ', features: ['速い', '簡単'], usageSteps: ['展開する'], screenshotUrl: '' });
    expect(app).not.toHaveProperty('id');
  });

  it('非公開・存在しないアプリは 404', async () => {
    expect((await request('/api/apps/draft-app')).status).toBe(404);
    expect((await request('/api/apps/nope')).status).toBe(404);
  });
});

describe('GET /api/apps/:slug/comments', () => {
  it('表示中のコメントと種類別件数を返す(非表示は含めない)', async () => {
    await insertComment({ type: 'bug', body: 'バグです' });
    await insertComment({ type: 'request', body: '要望です', reply: '対応します' });
    await insertComment({ type: 'impression', body: '非表示', status: 'hidden' });

    const res = await request('/api/apps/zip-tool/comments');
    const data = await res.json<{ comments: { body: string; reply: string | null }[]; counts: Record<string, number> }>();
    expect(data.comments.map((c) => c.body).sort()).toEqual(['バグです', '要望です']);
    expect(data.counts).toEqual({ all: 2, impression: 0, bug: 1, request: 1 });
    expect(data.comments).not.toContainEqual(expect.objectContaining({ ip_hash: expect.anything() }));
  });
});

describe('POST /api/apps/:slug/comments', () => {
  const post = (json: unknown, ip = '203.0.113.1') => request('/api/apps/zip-tool/comments', { method: 'POST', json, ip });

  it('匿名で投稿でき、生のIPは保存しない', async () => {
    const res = await post({ type: 'bug', body: '  落ちます  ', turnstileToken: TURNSTILE_OK });
    expect(res.status).toBe(201);
    const row = await env.DB.prepare('SELECT body, ip_hash, status FROM comments').first<{ body: string; ip_hash: string; status: string }>();
    expect(row?.body).toBe('落ちます');
    expect(row?.status).toBe('visible');
    expect(row?.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.ip_hash).not.toContain('203.0.113.1');
  });

  it('HTMLを含む本文もそのまま文字列として保存する', async () => {
    await post({ type: 'impression', body: '<script>alert(1)</script>', turnstileToken: TURNSTILE_OK });
    const { comments } = await (await request('/api/apps/zip-tool/comments')).json<{ comments: { body: string }[] }>();
    expect(comments[0]?.body).toBe('<script>alert(1)</script>');
  });

  it('入力が不正なら 400', async () => {
    expect((await post({ type: 'other', body: 'a', turnstileToken: TURNSTILE_OK })).status).toBe(400);
    expect((await post({ type: 'bug', body: '   ', turnstileToken: TURNSTILE_OK })).status).toBe(400);
    expect((await post({ type: 'bug', body: 'あ'.repeat(1001), turnstileToken: TURNSTILE_OK })).status).toBe(400);
    const broken = await request('/api/apps/zip-tool/comments', { method: 'POST', body: '{', headers: { 'Content-Type': 'application/json' } });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toEqual({ error: 'invalid_json' });
  });

  it('1000文字ちょうどは投稿できる', async () => {
    expect((await post({ type: 'bug', body: 'あ'.repeat(1000), turnstileToken: TURNSTILE_OK })).status).toBe(201);
  });

  it('Turnstile の検証に失敗したら 403', async () => {
    const res = await post({ type: 'bug', body: 'spam', turnstileToken: 'bad-token' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'turnstile_failed' });
    expect((await post({ type: 'bug', body: 'spam' })).status).toBe(403);
  });

  it('同じIPからの連投は 429、別のIPなら投稿できる', async () => {
    expect((await post({ type: 'bug', body: '1回目', turnstileToken: TURNSTILE_OK })).status).toBe(201);
    const second = await post({ type: 'bug', body: '2回目', turnstileToken: TURNSTILE_OK });
    expect(second.status).toBe(429);
    expect(await second.json()).toMatchObject({ error: 'too_many_requests' });
    expect((await post({ type: 'bug', body: '別の人', turnstileToken: TURNSTILE_OK }, '198.51.100.7')).status).toBe(201);
  });

  it('非公開アプリには投稿できない', async () => {
    const res = await request('/api/apps/draft-app/comments', { method: 'POST', json: { type: 'bug', body: 'x', turnstileToken: TURNSTILE_OK } });
    expect(res.status).toBe(404);
  });
});

describe('存在しないAPI', () => {
  it('JSON の 404 を返す', async () => {
    const res = await request('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});

describe('GET /api/config の envLabel', () => {
  it('ENV_LABEL が設定されているときだけ返す(npm run admin 用)', async () => {
    const app = (await import('../src/index')).default;
    const res = await app.request('/api/config', {}, { ...env, ENV_LABEL: '本番DBを操作中' });
    expect(await res.json()).toEqual({ turnstileSiteKey: env.TURNSTILE_SITE_KEY, envLabel: '本番DBを操作中' });
  });
});

describe('GET /api/config の publicSiteUrl', () => {
  it('PUBLIC_SITE_URL が設定されているときだけ、末尾の / を除いて返す(npm run admin 用)', async () => {
    const app = (await import('../src/index')).default;
    const res = await app.request('/api/config', {}, { ...env, PUBLIC_SITE_URL: 'https://example.test/' });
    expect(await res.json()).toEqual({ turnstileSiteKey: env.TURNSTILE_SITE_KEY, publicSiteUrl: 'https://example.test' });
  });
});
