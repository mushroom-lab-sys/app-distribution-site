import { Hono } from 'hono';
import { REPLY_BODY_MAX, isCommentStatus, type AppRow, type Env } from '../types';
import { requireAdmin } from '../lib/auth';
import { parseId, readJson } from '../lib/http';
import { toAdminApp, validateAppInput } from '../lib/app-input';
import { DOWNLOAD_COUNTS_SQL } from './public';

export const adminApi = new Hono<{ Bindings: Env }>();

adminApi.use('*', requireAdmin);

const FILTERS: Record<string, string> = {
  all: '1 = 1',
  unreplied: "c.reply IS NULL AND c.status = 'visible'",
  replied: 'c.reply IS NOT NULL',
  hidden: "c.status = 'hidden'",
};

/** コメント一覧(状態・アプリで絞り込み)と状態別件数 */
adminApi.get('/comments', async (c) => {
  const status = c.req.query('status') ?? 'all';
  const where = FILTERS[status];
  if (!where) return c.json({ error: 'invalid_status' }, 400);
  const appSlug = c.req.query('app');

  const appCond = appSlug ? 'AND a.slug = ?' : '';
  const binds = appSlug ? [appSlug] : [];

  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.type, c.body, c.status, c.reply, c.replied_at, c.created_at,
            a.slug AS app_slug, a.name AS app_name
       FROM comments c JOIN apps a ON a.id = c.app_id
      WHERE ${where} ${appCond}
      ORDER BY c.created_at DESC LIMIT 500`,
  )
    .bind(...binds)
    .all();

  const countRow = await c.env.DB.prepare(
    `SELECT
       COUNT(*) AS all_count,
       SUM(CASE WHEN c.reply IS NULL AND c.status = 'visible' THEN 1 ELSE 0 END) AS unreplied,
       SUM(CASE WHEN c.reply IS NOT NULL THEN 1 ELSE 0 END) AS replied,
       SUM(CASE WHEN c.status = 'hidden' THEN 1 ELSE 0 END) AS hidden
       FROM comments c JOIN apps a ON a.id = c.app_id
      WHERE 1 = 1 ${appCond}`,
  )
    .bind(...binds)
    .first<{ all_count: number; unreplied: number | null; replied: number | null; hidden: number | null }>();

  return c.json({
    comments: results,
    counts: {
      all: countRow?.all_count ?? 0,
      unreplied: countRow?.unreplied ?? 0,
      replied: countRow?.replied ?? 0,
      hidden: countRow?.hidden ?? 0,
    },
  });
});

/* ---------- アプリ管理 ---------- */

/** アプリ一覧(非公開も含む。コメントの絞り込みとアプリ管理で使う) */
adminApi.get('/apps', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.*, COALESCE(d.n, 0) AS downloads
       FROM apps a LEFT JOIN (${DOWNLOAD_COUNTS_SQL}) d ON d.app_id = a.id
      ORDER BY a.updated_at DESC, a.id DESC`,
  ).all<AppRow & { downloads: number }>();
  return c.json({ apps: results.map((r) => ({ ...toAdminApp(r), downloads: r.downloads })) });
});

async function slugTaken(db: D1Database, slug: string, exceptId: number | null): Promise<boolean> {
  const row = await db
    .prepare('SELECT id FROM apps WHERE slug = ? AND id != ?')
    .bind(slug, exceptId ?? 0)
    .first<{ id: number }>();
  return row !== null;
}

/** アプリの追加 */
adminApi.post('/apps', async (c) => {
  const v = validateAppInput(await readJson(c));
  if (!v.ok) return c.json({ error: 'invalid_app', field: v.field }, 400);
  const a = v.value;
  if (await slugTaken(c.env.DB, a.slug, null)) return c.json({ error: 'slug_taken' }, 409);

  const r = await c.env.DB.prepare(
    `INSERT INTO apps (slug, name, tagline, description, features, usage_steps, version, platform, language,
                       file_size, license, download_url, repo_url, screenshot_url, is_published)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      a.slug, a.name, a.tagline, a.description, JSON.stringify(a.features), JSON.stringify(a.usageSteps),
      a.version, a.platform, a.language, a.fileSize, a.license, a.downloadUrl, a.repoUrl, a.screenshotUrl,
      a.isPublished ? 1 : 0,
    )
    .run();
  return c.json({ ok: true, id: r.meta.last_row_id }, 201);
});

/** アプリの編集(全項目を上書き。更新日も新しくなる) */
adminApi.put('/apps/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) return c.json({ error: 'invalid_id' }, 400);
  const v = validateAppInput(await readJson(c));
  if (!v.ok) return c.json({ error: 'invalid_app', field: v.field }, 400);
  const a = v.value;
  if (await slugTaken(c.env.DB, a.slug, id)) return c.json({ error: 'slug_taken' }, 409);

  const r = await c.env.DB.prepare(
    `UPDATE apps SET slug = ?, name = ?, tagline = ?, description = ?, features = ?, usage_steps = ?,
                     version = ?, platform = ?, language = ?, file_size = ?, license = ?, download_url = ?,
                     repo_url = ?, screenshot_url = ?, is_published = ?, updated_at = datetime('now')
      WHERE id = ?`,
  )
    .bind(
      a.slug, a.name, a.tagline, a.description, JSON.stringify(a.features), JSON.stringify(a.usageSteps),
      a.version, a.platform, a.language, a.fileSize, a.license, a.downloadUrl, a.repoUrl, a.screenshotUrl,
      a.isPublished ? 1 : 0, id,
    )
    .run();
  if (r.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

/** 公開/非公開の切り替え(更新日は変えない) */
adminApi.patch('/apps/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) return c.json({ error: 'invalid_id' }, 400);
  const input = await readJson<{ isPublished: boolean }>(c);
  if (typeof input?.isPublished !== 'boolean') return c.json({ error: 'invalid_app', field: 'isPublished' }, 400);
  const r = await c.env.DB.prepare('UPDATE apps SET is_published = ? WHERE id = ?')
    .bind(input.isPublished ? 1 : 0, id)
    .run();
  if (r.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

/* ---------- コメント管理 ---------- */

/** 返信する(上書き可) */
adminApi.post('/comments/:id/reply', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) return c.json({ error: 'invalid_id' }, 400);
  const input = await readJson<{ reply: string }>(c);
  const reply = typeof input?.reply === 'string' ? input.reply.trim() : '';
  if (reply.length === 0 || reply.length > REPLY_BODY_MAX) {
    return c.json({ error: 'invalid_reply', max: REPLY_BODY_MAX }, 400);
  }
  const r = await c.env.DB.prepare(
    "UPDATE comments SET reply = ?, replied_at = datetime('now') WHERE id = ?",
  )
    .bind(reply, id)
    .run();
  if (r.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

/** 表示/非表示の切り替え */
adminApi.patch('/comments/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) return c.json({ error: 'invalid_id' }, 400);
  const input = await readJson<{ status: string }>(c);
  const status = input?.status;
  if (!isCommentStatus(status)) return c.json({ error: 'invalid_status' }, 400);
  const r = await c.env.DB.prepare('UPDATE comments SET status = ? WHERE id = ?').bind(status, id).run();
  if (r.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

/** コメントの削除(DBから完全に消える) */
adminApi.delete('/comments/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) return c.json({ error: 'invalid_id' }, 400);
  const r = await c.env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(id).run();
  if (r.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});
