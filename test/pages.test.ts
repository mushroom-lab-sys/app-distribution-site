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
