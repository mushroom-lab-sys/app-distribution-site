import { Hono } from 'hono';
import {
  COMMENT_BODY_MAX,
  COMMENT_TYPES,
  POST_INTERVAL_SECONDS,
  isCommentType,
  type AppRow,
  type CommentRow,
  type Env,
} from '../types';
import { verifyTurnstile } from '../lib/turnstile';
import { hashIp } from '../lib/hash';
import { parseStringArray, readJson } from '../lib/http';

export const publicApi = new Hono<{ Bindings: Env }>();

export async function findPublishedApp(db: D1Database, slug: string): Promise<AppRow | null> {
  return db.prepare('SELECT * FROM apps WHERE slug = ? AND is_published = 1').bind(slug).first<AppRow>();
}

/** フロントに渡す設定(公開してよい値のみ) */
publicApi.get('/config', (c) =>
  c.json({
    turnstileSiteKey: c.env.TURNSTILE_SITE_KEY,
    ...(c.env.ENV_LABEL ? { envLabel: c.env.ENV_LABEL } : {}),
    ...(c.env.PUBLIC_SITE_URL ? { publicSiteUrl: c.env.PUBLIC_SITE_URL.replace(/\/+$/, '') } : {}),
  }),
);

/** アプリごとのダウンロード数(downloads を集計したサブクエリ。apps に LEFT JOIN して使う) */
export const DOWNLOAD_COUNTS_SQL = 'SELECT app_id, COUNT(*) AS n FROM downloads GROUP BY app_id';

/** アプリ一覧(新しい順)。ダウンロード数つき(トップの総数・ランキングに使う) */
publicApi.get('/apps', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.slug, a.name, a.tagline, a.version, a.platform, a.language, a.updated_at,
            COALESCE(d.n, 0) AS downloads
       FROM apps a LEFT JOIN (${DOWNLOAD_COUNTS_SQL}) d ON d.app_id = a.id
      WHERE a.is_published = 1
      ORDER BY a.updated_at DESC, a.id DESC`,
  ).all();
  return c.json({ apps: results });
});

/** アプリ詳細 */
publicApi.get('/apps/:slug', async (c) => {
  const app = await findPublishedApp(c.env.DB, c.req.param('slug'));
  if (!app) return c.json({ error: 'not_found' }, 404);
  const dl = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM downloads WHERE app_id = ?').bind(app.id).first<{ n: number }>();
  return c.json({
    app: {
      downloads: dl?.n ?? 0,
      slug: app.slug,
      name: app.name,
      tagline: app.tagline,
      description: app.description,
      features: parseStringArray(app.features),
      usageSteps: parseStringArray(app.usage_steps),
      version: app.version,
      platform: app.platform,
      language: app.language,
      fileSize: app.file_size,
      license: app.license,
      downloadUrl: app.download_url,
      repoUrl: app.repo_url,
      screenshotUrl: app.screenshot_url,
      updatedAt: app.updated_at,
    },
  });
});

/** 公開中のコメント一覧と種類別の件数 */
publicApi.get('/apps/:slug/comments', async (c) => {
  const app = await findPublishedApp(c.env.DB, c.req.param('slug'));
  if (!app) return c.json({ error: 'not_found' }, 404);

  const { results } = await c.env.DB.prepare(
    `SELECT id, type, body, reply, replied_at, created_at
       FROM comments WHERE app_id = ? AND status = 'visible'
      ORDER BY created_at DESC LIMIT 200`,
  )
    .bind(app.id)
    .all<Pick<CommentRow, 'id' | 'type' | 'body' | 'reply' | 'replied_at' | 'created_at'>>();

  const counts: Record<string, number> = { all: results.length };
  for (const t of COMMENT_TYPES) counts[t] = results.filter((r) => r.type === t).length;

  return c.json({
    comments: results.map((r) => ({
      id: r.id,
      type: r.type,
      body: r.body,
      reply: r.reply,
      repliedAt: r.replied_at,
      createdAt: r.created_at,
    })),
    counts,
  });
});

/** 匿名コメントの投稿 */
publicApi.post('/apps/:slug/comments', async (c) => {
  const app = await findPublishedApp(c.env.DB, c.req.param('slug'));
  if (!app) return c.json({ error: 'not_found' }, 404);

  const input = await readJson<{ type: string; body: string; turnstileToken: string }>(c);
  if (!input) return c.json({ error: 'invalid_json' }, 400);

  const type = input.type;
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  const token = typeof input.turnstileToken === 'string' ? input.turnstileToken : '';

  if (!isCommentType(type)) return c.json({ error: 'invalid_type' }, 400);
  if (body.length === 0 || body.length > COMMENT_BODY_MAX) {
    return c.json({ error: 'invalid_body', max: COMMENT_BODY_MAX }, 400);
  }

  const ip = c.req.header('CF-Connecting-IP') ?? '';
  if (!(await verifyTurnstile(c.env.TURNSTILE_SECRET_KEY, token, ip))) {
    return c.json({ error: 'turnstile_failed' }, 403);
  }

  const ipHash = await hashIp(ip, c.env.IP_HASH_SALT ?? '');
  const recent = await c.env.DB.prepare(
    `SELECT COUNT(*) AS n FROM comments WHERE ip_hash = ? AND created_at > datetime('now', ?)`,
  )
    .bind(ipHash, `-${POST_INTERVAL_SECONDS} seconds`)
    .first<{ n: number }>();
  if (recent && recent.n > 0) {
    return c.json({ error: 'too_many_requests', retryAfter: POST_INTERVAL_SECONDS }, 429);
  }

  const result = await c.env.DB.prepare(
    'INSERT INTO comments (app_id, type, body, ip_hash) VALUES (?, ?, ?, ?)',
  )
    .bind(app.id, type, body, ipHash)
    .run();

  return c.json({ ok: true, id: result.meta.last_row_id }, 201);
});
