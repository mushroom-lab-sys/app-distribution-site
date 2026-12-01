import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { insertComment, makeJwt, request } from './helpers';

let jwt = '';
beforeEach(async () => {
  jwt = await makeJwt();
});
const admin = (path: string, init: Parameters<typeof request>[1] = {}) => request(path, { ...init, jwt });

interface CommentList {
  comments: { body: string }[];
  counts: Record<string, number>;
}

describe('コメント管理', () => {
  it('状態で絞り込みでき、状態別件数を返す', async () => {
    await insertComment({ body: '未返信' });
    await insertComment({ body: '返信済み', reply: 'どうも' });
    await insertComment({ body: '非表示', status: 'hidden' });
    await insertComment({ appId: 2, body: '下書きアプリへの投稿' });

    const list = async (q: string) => (await admin(`/api/admin/comments?${q}`)).json<CommentList>();
    const all = await list('status=all');
    expect(all.counts).toEqual({ all: 4, unreplied: 2, replied: 1, hidden: 1 });
    expect((await list('status=unreplied')).comments.map((c) => c.body).sort()).toEqual(['下書きアプリへの投稿', '未返信'].sort());
    expect((await list('status=replied')).comments.map((c) => c.body)).toEqual(['返信済み']);
    expect((await list('status=hidden')).comments.map((c) => c.body)).toEqual(['非表示']);

    const byApp = await list('status=all&app=zip-tool');
    expect(byApp.counts.all).toBe(3);
    expect((await admin('/api/admin/comments?status=bogus')).status).toBe(400);
  });

  it('返信(上書き可)・非表示・再表示・削除', async () => {
    const id = await insertComment({ body: 'バグ' });

    expect((await admin(`/api/admin/comments/${id}/reply`, { method: 'POST', json: { reply: '直しました' } })).status).toBe(200);
    expect((await admin(`/api/admin/comments/${id}/reply`, { method: 'POST', json: { reply: '  v1.0.1 で直しました ' } })).status).toBe(200);
    const row = await env.DB.prepare('SELECT reply, replied_at FROM comments WHERE id = ?')
      .bind(id)
      .first<{ reply: string; replied_at: string }>();
    expect(row?.reply).toBe('v1.0.1 で直しました');
    expect(row?.replied_at).toBeTruthy();

    expect((await admin(`/api/admin/comments/${id}`, { method: 'PATCH', json: { status: 'hidden' } })).status).toBe(200);
    const pub = await (await request('/api/apps/zip-tool/comments')).json<CommentList>();
    expect(pub.comments).toHaveLength(0);
    expect((await admin(`/api/admin/comments/${id}`, { method: 'PATCH', json: { status: 'visible' } })).status).toBe(200);

    expect((await admin(`/api/admin/comments/${id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await admin(`/api/admin/comments/${id}`, { method: 'DELETE' })).status).toBe(404);
  });

  it('不正な入力・存在しないIDを弾く', async () => {
    const id = await insertComment({});
    expect((await admin(`/api/admin/comments/${id}/reply`, { method: 'POST', json: { reply: '' } })).status).toBe(400);
    expect((await admin(`/api/admin/comments/${id}/reply`, { method: 'POST', json: { reply: 'あ'.repeat(2001) } })).status).toBe(400);
    expect((await admin(`/api/admin/comments/${id}`, { method: 'PATCH', json: { status: 'deleted' } })).status).toBe(400);
    expect((await admin('/api/admin/comments/abc', { method: 'DELETE' })).status).toBe(400);
    expect((await admin('/api/admin/comments/0', { method: 'DELETE' })).status).toBe(400);
    expect((await admin('/api/admin/comments/9999/reply', { method: 'POST', json: { reply: 'x' } })).status).toBe(404);
  });
});

describe('アプリ管理', () => {
  const valid = {
    slug: 'new-app',
    name: '新しいアプリ',
    tagline: '一言',
    features: ['機能A', '  ', '機能B'],
    usageSteps: ['手順1'],
    version: 'v0.1.0',
    downloadUrl: 'https://github.com/u/new/releases/latest',
    repoUrl: 'https://github.com/u/new',
    screenshotUrl: 'https://raw.githubusercontent.com/u/new/main/shot.png',
    isPublished: true,
  };

  it('一覧は非公開も含めて返す', async () => {
    const { apps } = await (await admin('/api/admin/apps')).json<{ apps: { slug: string; isPublished: boolean }[] }>();
    expect(apps.map((a) => [a.slug, a.isPublished])).toEqual([
      ['draft-app', false],
      ['zip-tool', true],
    ]);
  });

  it('追加すると公開APIに出る(空行は除く)', async () => {
    const res = await admin('/api/admin/apps', { method: 'POST', json: valid });
    expect(res.status).toBe(201);
    const { app } = await (await request('/api/apps/new-app')).json<{ app: Record<string, unknown> }>();
    expect(app).toMatchObject({ name: '新しいアプリ', features: ['機能A', '機能B'], screenshotUrl: valid.screenshotUrl });
  });

  it('入力チェック: slug の形式、必須項目、URL、配列', async () => {
    const bad = async (patch: Record<string, unknown>) => {
      const res = await admin('/api/admin/apps', { method: 'POST', json: { ...valid, ...patch } });
      return [res.status, ((await res.json()) as { field?: string }).field];
    };
    expect(await bad({ slug: 'Has Space' })).toEqual([400, 'slug']);
    expect(await bad({ slug: '-bad-' })).toEqual([400, 'slug']);
    expect(await bad({ name: '' })).toEqual([400, 'name']);
    expect(await bad({ name: 'あ'.repeat(101) })).toEqual([400, 'name']);
    expect(await bad({ repoUrl: 'javascript:alert(1)' })).toEqual([400, 'repoUrl']);
    expect(await bad({ downloadUrl: '/relative' })).toEqual([400, 'downloadUrl']);
    expect(await bad({ features: 'not array' })).toEqual([400, 'features']);
    expect(await bad({ usageSteps: Array(31).fill('x') })).toEqual([400, 'usageSteps']);
    expect(await bad({ isPublished: 'yes' })).toEqual([400, 'isPublished']);
  });

  it('slug の重複は 409', async () => {
    expect((await admin('/api/admin/apps', { method: 'POST', json: { ...valid, slug: 'zip-tool' } })).status).toBe(409);
    expect((await admin('/api/admin/apps/2', { method: 'PUT', json: { ...valid, slug: 'zip-tool' } })).status).toBe(409);
    // 自分自身の slug のままなら更新できる
    expect((await admin('/api/admin/apps/1', { method: 'PUT', json: { ...valid, slug: 'zip-tool' } })).status).toBe(200);
  });

  it('編集すると全項目が上書きされ、更新日が新しくなる', async () => {
    const res = await admin('/api/admin/apps/2', { method: 'PUT', json: { ...valid, slug: 'renamed' } });
    expect(res.status).toBe(200);
    const row = await env.DB.prepare('SELECT slug, name, is_published, updated_at FROM apps WHERE id = 2').first<{
      slug: string;
      name: string;
      is_published: number;
      updated_at: string;
    }>();
    expect(row).toMatchObject({ slug: 'renamed', name: '新しいアプリ', is_published: 1 });
    expect(row!.updated_at > '2026-01-03 00:00:00').toBe(true);
    expect((await admin('/api/admin/apps/999', { method: 'PUT', json: valid })).status).toBe(404);
  });

  it('公開/非公開の切り替え(更新日は変わらない)', async () => {
    expect((await admin('/api/admin/apps/1', { method: 'PATCH', json: { isPublished: false } })).status).toBe(200);
    expect((await request('/api/apps/zip-tool')).status).toBe(404);
    const row = await env.DB.prepare('SELECT updated_at FROM apps WHERE id = 1').first<{ updated_at: string }>();
    expect(row?.updated_at).toBe('2026-01-02 00:00:00');
    expect((await admin('/api/admin/apps/1', { method: 'PATCH', json: { isPublished: 'no' } })).status).toBe(400);
    expect((await admin('/api/admin/apps/999', { method: 'PATCH', json: { isPublished: true } })).status).toBe(404);
  });
});
