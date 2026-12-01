import { Hono, type Context } from 'hono';
import type { AppRow, Env } from '../types';
import { SLUG_PATTERN, isHttpUrlOrEmpty } from '../lib/app-input';
import { hashIp } from '../lib/hash';
import { findPublishedApp } from './public';

/**
 * HTMLページのうち Worker を通すもの(wrangler.jsonc の run_worker_first に "/apps/*" を指定)。
 * それ以外のページは public/ から静的に配信される。
 */
export const pages = new Hono<{ Bindings: Env }>();

/** app.html の <title> などに入っている、アプリ名に置き換える目印 */
const TITLE_MARKER = 'アプリ詳細';

/** 404.html を 404 ステータスで返す */
export async function notFoundPage(c: Context<{ Bindings: Env }>): Promise<Response> {
  const res = await c.env.ASSETS.fetch(new URL('/404', c.req.url));
  return new Response(res.body, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

/** app.html にアプリごとの <title>・description・OGP を差し込む(クローラーはJSを実行しないため) */
function injectAppMeta(res: Response, app: AppRow, pageUrl: string): Response {
  let titleText = '';
  const replaceMarker = (v: string | null) => (v ?? '').replace(TITLE_MARKER, app.name);

  const rewritten = new HTMLRewriter()
    .on('title', {
      text(chunk) {
        titleText += chunk.text;
        chunk.remove();
        if (chunk.lastInTextNode) chunk.after(replaceMarker(titleText));
      },
    })
    .on('meta[property="og:title"]', {
      element(e) {
        e.setAttribute('content', replaceMarker(e.getAttribute('content')));
      },
    })
    .on('meta[name="description"], meta[property="og:description"]', {
      element(e) {
        if (app.tagline) e.setAttribute('content', app.tagline);
      },
    })
    .on('meta[property="og:url"], link[rel="canonical"]', {
      element(e) {
        e.setAttribute(e.tagName === 'link' ? 'href' : 'content', pageUrl);
      },
    })
    .on('meta[property="og:image"]', {
      element(e) {
        // OGP画像は絶対URLが必要。スクリーンショットがあればそれを、なければサイト共通画像を使う
        if (/^https?:\/\//.test(app.screenshot_url)) {
          e.setAttribute('content', app.screenshot_url);
        } else {
          const current = e.getAttribute('content') ?? '';
          if (current.startsWith('/')) e.setAttribute('content', new URL(current, pageUrl).href);
        }
      },
    })
    .transform(res);

  const headers = new Headers(rewritten.headers);
  headers.delete('ETag'); // 中身を書き換えたので静的ファイルの ETag は使えない
  headers.set('Cache-Control', 'public, max-age=60');
  return new Response(rewritten.body, { status: 200, headers });
}

/** アプリ詳細: /apps/:slug → app.html */
pages.get('/apps/:slug', async (c) => {
  const slug = c.req.param('slug');
  const app = SLUG_PATTERN.test(slug) ? await findPublishedApp(c.env.DB, slug) : null;
  if (!app) return notFoundPage(c);

  const url = new URL(c.req.url);
  const res = await c.env.ASSETS.fetch(new URL('/app', url));
  return injectAppMeta(res, app, `${url.origin}/apps/${app.slug}`);
});

/** 検索エンジンやリンクプレビューのクローラー(ダウンロード数に数えない) */
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|curl|wget|python-requests|headless/i;

/**
 * ダウンロード: /apps/:slug/download → 数えてから GitHub Releases へ転送する。
 * 同じ人(IPハッシュ)・同じアプリ・同じ日の重複は1回と数える(downloads の主キー)
 */
pages.get('/apps/:slug/download', async (c) => {
  const slug = c.req.param('slug');
  const app = SLUG_PATTERN.test(slug) ? await findPublishedApp(c.env.DB, slug) : null;
  if (!app || !isHttpUrlOrEmpty(app.download_url) || !app.download_url) return notFoundPage(c);

  if (!BOT_UA.test(c.req.header('User-Agent') ?? '')) {
    const ipHash = await hashIp(c.req.header('CF-Connecting-IP') ?? '', c.env.IP_HASH_SALT ?? '');
    await c.env.DB.prepare("INSERT OR IGNORE INTO downloads (app_id, ip_hash, day) VALUES (?, ?, date('now'))")
      .bind(app.id, ipHash)
      .run();
  }

  c.header('Cache-Control', 'no-store');
  return c.redirect(app.download_url, 302);
});

/** 末尾スラッシュ付きはスラッシュなしへ */
pages.get('/apps/:slug/', (c) => c.redirect(`/apps/${encodeURIComponent(c.req.param('slug'))}`, 301));
