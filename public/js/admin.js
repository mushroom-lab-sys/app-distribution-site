import { api, el, errorMessage, formatDate, showEnvBanner, typeTag } from './common.js';

showEnvBanner();

const STATUS_TABS = [
  ['all', 'すべて'],
  ['unreplied', '未返信'],
  ['replied', '返信済み'],
  ['hidden', '非表示'],
];
const state = { status: 'all', app: '', counts: {} };
const $ = (id) => document.getElementById(id);

function setMessage(text, kind = '') {
  const m = $('admin-message');
  m.textContent = text;
  m.className = `form-message ${kind}`;
}

function renderTabs() {
  $('status-tabs').replaceChildren(
    ...STATUS_TABS.map(([key, label]) =>
      el(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'tab',
          'aria-selected': String(state.status === key),
          onclick: () => {
            state.status = key;
            load();
          },
        },
        label,
        el('span', { class: 'count', text: String(state.counts[key] ?? 0) }),
      ),
    ),
  );
}

async function act(fn, doneText) {
  try {
    await fn();
    setMessage(doneText, 'success');
    await load();
  } catch (err) {
    setMessage(errorMessage(err), 'error');
  }
}

function commentCard(c) {
  const hidden = c.status === 'hidden';
  const needsReply = !c.reply && !hidden;
  const replyId = `reply-${c.id}`;
  const textarea = el('textarea', { id: replyId, rows: 2, maxlength: 2000, placeholder: '返信内容を入力' });

  return el(
    'article',
    { class: `panel admin-comment${hidden ? ' is-hidden' : ''}` },
    el(
      'div',
      { class: 'comment-meta' },
      typeTag(c.type),
      el('span', { style: 'color:var(--ink);font-weight:500', text: c.app_name }),
      el('span', { text: formatDate(c.created_at, true) }),
      el('span', { class: 'mono', style: 'font-size:12px', text: `#${c.id}` }),
      hidden ? el('span', { class: 'tag tag-hidden', text: '非表示中' }) : null,
    ),
    el('p', { class: 'comment-body', text: c.body }),
    c.reply ? el('div', { class: 'reply', style: 'margin-left:0' }, el('span', { class: 'reply-label', text: '返信済み' }), el('p', { text: c.reply })) : null,
    needsReply ? el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('label', { for: replyId, style: 'font-size:13px;font-weight:500', text: '返信' }), textarea) : null,
    el(
      'div',
      { class: 'admin-actions' },
      needsReply
        ? el('button', {
            type: 'button',
            class: 'btn btn-primary',
            text: '返信する',
            onclick: () => {
              const reply = textarea.value.trim();
              if (!reply) return setMessage('返信内容を入力してください。', 'error');
              act(() => api(`/api/admin/comments/${c.id}/reply`, { method: 'POST', json: { reply } }), '返信しました。');
            },
          })
        : null,
      el('button', {
        type: 'button',
        class: 'btn btn-secondary',
        text: hidden ? '再表示' : '非表示',
        onclick: () =>
          act(
            () => api(`/api/admin/comments/${c.id}`, { method: 'PATCH', json: { status: hidden ? 'visible' : 'hidden' } }),
            hidden ? '再表示しました。' : '非表示にしました。',
          ),
      }),
      el('button', {
        type: 'button',
        class: 'btn btn-danger',
        text: '削除',
        onclick: () => {
          if (!confirm(`コメント #${c.id} を削除します。元に戻せません。よろしいですか？`)) return;
          act(() => api(`/api/admin/comments/${c.id}`, { method: 'DELETE' }), '削除しました。');
        },
      }),
    ),
  );
}

async function load() {
  const q = new URLSearchParams({ status: state.status });
  if (state.app) q.set('app', state.app);
  try {
    const { comments, counts } = await api(`/api/admin/comments?${q}`);
    state.counts = counts;
    $('badge-unreplied').textContent = String(counts.unreplied ?? 0);
    renderTabs();
    $('admin-list').replaceChildren(...(comments.length ? comments.map(commentCard) : [el('p', { class: 'empty', text: '該当するコメントはありません。' })]));
  } catch (err) {
    renderTabs();
    setMessage(errorMessage(err), 'error');
  }
}

async function main() {
  try {
    const { apps } = await api('/api/admin/apps');
    $('app-filter').append(...apps.map((a) => el('option', { value: a.slug, text: a.name })));
  } catch (err) {
    setMessage(errorMessage(err), 'error');
  }
  $('app-filter').addEventListener('change', (e) => {
    state.app = e.target.value;
    load();
  });
  await load();
}

main();
