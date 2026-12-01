import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { makeJwt, request } from './helpers';

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36';

const download = (slug: string, ip = '203.0.113.1', ua = BROWSER_UA) =>
  request(`/apps/${slug}/download`, { ip, headers: { 'User-Agent': ua }, redirect: 'manual' });

const countOf = async (slug: string) => {
  const { app } = await (await request(`/api/apps/${slug}`)).json<{ app: { downloads: number } }>();
  return app.downloads;
};

describe('ダウンロード /apps/:slug/download', () => {
  it('数えてから GitHub Releases へ 302 で転送する', async () => {
    const res = await download('zip-tool');
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('https://github.com/u/zip/releases/latest');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await countOf('zip-tool')).toBe(1);
  });

  it('同じ人の同じ日のダウンロードは1回と数え、別の人なら増える', async () => {
    await download('zip-tool');
    await download('zip-tool');
    expect(await countOf('zip-tool')).toBe(1);
    await download('zip-tool', '198.51.100.7');
    expect(await countOf('zip-tool')).toBe(2);
  });

  it('別の日なら同じ人でも数える', async () => {
    await env.DB.prepare("INSERT INTO downloads (app_id, ip_hash, day) VALUES (1, 'someone', '2026-01-01')").run();
    await env.DB.prepare("INSERT INTO downloads (app_id, ip_hash, day) VALUES (1, 'someone', '2026-01-02')").run();
    expect(await countOf('zip-tool')).toBe(2);
  });

  it('生のIPは保存しない', async () => {
    await download('zip-tool', '203.0.113.99');
    const row = await env.DB.prepare('SELECT ip_hash FROM downloads').first<{ ip_hash: string }>();
    expect(row?.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.ip_hash).not.toContain('203.0.113.99');
  });

  it('クローラーは転送するが数えない', async () => {
    const res = await download('zip-tool', '203.0.113.5', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
    expect(res.status).toBe(302);
    expect(await countOf('zip-tool')).toBe(0);
  });

  it('非公開・存在しない・ダウンロードURLが未設定のアプリは 404', async () => {
    expect((await download('draft-app')).status).toBe(404);
    expect((await download('nope')).status).toBe(404);
    await env.DB.prepare("UPDATE apps SET download_url = '' WHERE id = 1").run();
    expect((await download('zip-tool')).status).toBe(404);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM downloads').first<{ n: number }>();
    expect(n?.n).toBe(0);
  });
});

describe('ダウンロード数の集計', () => {
  it('アプリ一覧に公開アプリごとのダウンロード数が付く(0件のアプリは0)', async () => {
    await env.DB.prepare("INSERT INTO apps (id, slug, name, download_url, is_published) VALUES (3, 'second-app', '2つ目', 'https://github.com/u/second/releases/latest', 1)").run();
    await download('zip-tool', '203.0.113.1');
    await download('zip-tool', '203.0.113.2');
    await download('second-app', '203.0.113.1');
    // 下書きアプリの分(直接投入)は一覧にも合計にも出ない
    await env.DB.prepare("INSERT INTO downloads (app_id, ip_hash, day) VALUES (2, 'x', '2026-01-01')").run();

    const { apps } = await (await request('/api/apps')).json<{ apps: { slug: string; downloads: number }[] }>();
    expect(Object.fromEntries(apps.map((a) => [a.slug, a.downloads]))).toEqual({ 'zip-tool': 2, 'second-app': 1 });
  });

  it('管理APIのアプリ一覧にも非公開を含めてダウンロード数が付く', async () => {
    await env.DB.prepare("INSERT INTO downloads (app_id, ip_hash, day) VALUES (2, 'x', '2026-01-01')").run();
    const res = await request('/api/admin/apps', { jwt: await makeJwt() });
    const { apps } = await res.json<{ apps: { slug: string; downloads: number }[] }>();
    expect(Object.fromEntries(apps.map((a) => [a.slug, a.downloads]))).toEqual({ 'zip-tool': 0, 'draft-app': 1 });
  });
});
