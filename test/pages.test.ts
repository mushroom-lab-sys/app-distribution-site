import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { request } from './helpers';

describe('アプリ詳細ページ /apps/:slug', () => {
  it('app.html を返し、タイトル・OGPにアプリ情報を差し込む', async () => {
    const res = await request('http://example.test/apps/zip-tool');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('<title>Zipファイル化アプリ | ');
    expect(html).toContain('<meta property="og:title" content="Zipファイル化アプリ | ');
    expect(html).toContain('<meta property="og:description" content="フォルダをZipに">');
    expect(html).toContain('<meta property="og:url" content="http://example.test/apps/zip-tool">');
    expect(html).toContain('<meta property="og:image" content="http://example.test/og-image.png">');
    expect(html).toContain('id="comment-form"');
  });

  it('アプリ名に含まれるHTMLはエスケープされる', async () => {
    await env.DB.prepare('UPDATE apps SET name = ?, screenshot_url = ? WHERE id = 1').bind('<b>"x"</b>', 'https://img.example/s.png').run();
    const html = await (await request('/apps/zip-tool')).text();
    expect(html).not.toContain('<b>"x"</b>');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('<meta property="og:image" content="https://img.example/s.png">');
  });

  it('非公開・存在しない・不正な slug は 404 ページ', async () => {
    for (const path of ['/apps/draft-app', '/apps/nope', '/apps/Bad%20Slug']) {
      const res = await request(path);
      expect(res.status, path).toBe(404);
      expect(await res.text()).toContain('ページが見つかりません');
    }
  });

  it('末尾スラッシュ付きはリダイレクト', async () => {
    const res = await request('/apps/zip-tool/', { redirect: 'manual' });
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('/apps/zip-tool');
  });
});

describe('SEO: アプリ詳細ページの本文と構造化データ', () => {
  const jsonLd = (html: string) =>
    [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));

  it('本文(名前・キャッチコピー・機能・使い方)を HTML に直接入れ、表示状態にする', async () => {
    const html = await (await request('/apps/zip-tool')).text();
    expect(html).toContain('<h1 id="app-name">Zipファイル化アプリ</h1>');
    expect(html).toContain('<span class="muted" id="app-tagline">フォルダをZipに</span>');
    expect(html).toContain('<ul id="app-features"><li>速い</li><li>簡単</li></ul>');
    expect(html).toContain('<ol id="app-usage"><li>展開する</li></ol>');
    expect(html).toMatch(/<div class="detail" id="detail">/);
  });

  it('SoftwareApplication(無料)とパンくずの構造化データを出す', async () => {
    const html = await (await request('http://example.test/apps/zip-tool')).text();
    const [software, breadcrumb] = jsonLd(html);
    expect(software).toMatchObject({
      '@type': 'SoftwareApplication',
      name: 'Zipファイル化アプリ',
      url: 'http://example.test/apps/zip-tool',
      softwareVersion: '1.0.0',
      downloadUrl: 'http://example.test/apps/zip-tool/download',
      offers: { price: '0', priceCurrency: 'JPY' },
    });
    expect(breadcrumb.itemListElement.map((i: { item: string }) => i.item)).toEqual(['http://example.test/', 'http://example.test/apps/zip-tool']);
  });

  it('アプリ情報に含まれる HTML・</script> で本文も構造化データも壊れない', async () => {
    await env.DB.prepare("UPDATE apps SET description = ?, features = ? WHERE id = 1")
      .bind('説明</script><script>alert(1)</script>', JSON.stringify(['<img src=x onerror=alert(1)>']))
      .run();
    const html = await (await request('/apps/zip-tool')).text();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    const [software] = jsonLd(html);
    expect(software.description).toBe('フォルダをZipに');
  });

  it('キャッチコピーが空なら概要の先頭を description に使う', async () => {
    await env.DB.prepare("UPDATE apps SET tagline = '', description = ? WHERE id = 1").bind('毎月の作業を自動化します。'.repeat(20)).run();
    const html = await (await request('/apps/zip-tool')).text();
    const desc = html.match(/<meta name="description" content="([^"]*)">/)?.[1] ?? '';
    expect(desc.startsWith('毎月の作業を自動化します。')).toBe(true);
    expect(desc.length).toBeLessThanOrEqual(120);
  });
});

describe('SEO: /sitemap.xml', () => {
  it('トップと公開中のアプリだけを更新日つきで載せる(下書きは載せない)', async () => {
    const res = await request('http://example.test/sitemap.xml');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('application/xml');
    const xml = await res.text();
    expect(xml).toContain('<loc>http://example.test/</loc><lastmod>2026-01-02</lastmod>');
    expect(xml).toContain('<loc>http://example.test/apps/zip-tool</loc><lastmod>2026-01-02</lastmod>');
    expect(xml).not.toContain('draft-app');
  });
});
