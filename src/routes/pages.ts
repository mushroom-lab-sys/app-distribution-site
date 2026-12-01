import { Hono, type Context } from 'hono';
import type { AppRow, Env } from '../types';
import { SLUG_PATTERN, isHttpUrlOrEmpty } from '../lib/app-input';
import { hashIp } from '../lib/hash';
import { parseStringArray } from '../lib/http';
import { SITE_AUTHOR, SITE_AUTHOR_URL, SITE_NAME, escapeHtml, jsonForScript, toIsoDate } from '../lib/site';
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

/** 検索結果・SNS に出す説明文。キャッチコピーがなければ概要の先頭を使う */
function appSummary(app: AppRow): string {
  const text = app.tagline || app.description.replace(/\s+/g, ' ').trim();
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}

/** 構造化データ(schema.org): 無料の Windows ソフトウェアであることと、パンくず */
function appJsonLd(app: AppRow, pageUrl: string): unknown[] {
  const origin = new URL(pageUrl).origin;
  const software: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name,
    description: appSummary(app),
    url: pageUrl,
    applicationCategory: 'BusinessApplication',
    operatingSystem: app.platform || 'Windows',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY' },
    author: { '@type': 'Person', name: SITE_AUTHOR, url: SITE_AUTHOR_URL },
    inLanguage: 'ja',
  };
  if (app.version) software.softwareVersion = app.version.replace(/^v/i, '');
  if (app.download_url) software.downloadUrl = `${pageUrl}/download`;
  if (app.file_size) software.fileSize = app.file_size;
  if (/^https?:\/\//.test(app.screenshot_url)) software.screenshot = app.screenshot_url;
  if (app.updated_at) software.dateModified = toIsoDate(app.updated_at);
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: app.name, item: pageUrl },
    ],
  };
  return [software, breadcrumb];
}

/** 要素の中身を文字列で置き換える(HTMLとしては解釈させない) */
const setText = (value: string) => ({
  element(e: Element) {
    e.setInnerContent(value || '—');
  },
});

/** リストの中身を <li> で置き換える(各項目はエスケープ) */
const setList = (items: string[]) => ({
  element(e: Element) {
    e.setInnerContent(items.map((x) => `<li>${escapeHtml(x)}</li>`).join(''), { html: true });
  },
});

/**
 * app.html にアプリごとの <title>・description・OGP・構造化データと、本文(名前・概要・機能・使い方・スペック)を
 * 差し込む。検索エンジンが JavaScript を実行しなくても内容を読めるようにするため(表示後は app.js が同じ内容で描き直す)
 */
function injectAppMeta(res: Response, app: AppRow, pageUrl: string): Response {
  let titleText = '';
  const replaceMarker = (v: string | null) => (v ?? '').replace(TITLE_MARKER, app.name);
  const summary = appSummary(app);

  const rewritten = new HTMLRewriter()
    .on('head', {
      element(e) {
        for (const data of appJsonLd(app, pageUrl)) {
          e.append(`<script type="application/ld+json">${jsonForScript(data)}</script>`, { html: true });
        }
      },
    })
    .on('#crumb-name', setText(app.name))
    .on('#app-name', setText(app.name))
    .on('#app-tagline', setText(app.tagline))
    .on('#app-description', setText(app.description))
    .on('#app-features', setList(parseStringArray(app.features)))
    .on('#app-usage', setList(parseStringArray(app.usage_steps)))
    .on('#spec-version', setText(app.version))
    .on('#spec-platform', setText(app.platform))
    .on('#spec-size', setText(app.file_size))
    .on('#spec-license', setText(app.license))
    .on('#detail', {
      element(e) {
        e.removeAttribute('hidden');
      },
    })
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
        if (summary) e.setAttribute('content', summary);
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

/** サイトマップ: トップと公開中のアプリ詳細ページ(更新日つき)。検索エンジンにページの存在を伝える */
pages.get('/sitemap.xml', async (c) => {
  const origin = new URL(c.req.url).origin;
  const { results } = await c.env.DB.prepare(
    'SELECT slug, updated_at FROM apps WHERE is_published = 1 ORDER BY updated_at DESC',
  ).all<{ slug: string; updated_at: string }>();

  const latest = results[0]?.updated_at;
  const urls = [
    { loc: `${origin}/`, lastmod: latest },
    ...results.map((a) => ({ loc: `${origin}/apps/${encodeURIComponent(a.slug)}`, lastmod: a.updated_at })),
  ];
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) => `  <url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod.slice(0, 10)}</lastmod>` : ''}</url>`,
    ),
    '</urlset>',
    '',
  ].join('\n');
  return c.body(body, 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
});

/** 末尾スラッシュ付きはスラッシュなしへ */
pages.get('/apps/:slug/', (c) => c.redirect(`/apps/${encodeURIComponent(c.req.param('slug'))}`, 301));
