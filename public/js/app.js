import { COMMENT_TYPES, api, appPath, el, errorMessage, formatDate, safeUrl, typeTag } from './common.js';

/** /apps/:slug から slug を取り出す。旧URL(/app.html?slug=xxx)にも対応する */
function getSlug() {
  const m = location.pathname.match(/^\/apps\/([^/]+)\/?$/);
  if (m) {
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return '';
    }
  }
  return new URLSearchParams(location.search).get('slug') || '';
}

const slug = getSlug();
// 旧URLで来たら新しいURLに置き換える
const legacyUrl = !location.pathname.startsWith('/apps/') && slug;
if (legacyUrl) location.replace(appPath(slug));
const state = { formType: 'impression', filter: 'all', comments: [], counts: {}, turnstileWidgetId: null };

const $ = (id) => document.getElementById(id);

function setText(id, value) {
  $(id).textContent = value || '—';
}

function renderApp(app) {
  // サーバー側(src/routes/pages.ts)でも置き換えているが、念のためここでも行う
  document.title = document.title.replace('アプリ詳細', app.name);
  setText('crumb-name', app.name);
  setText('app-name', app.name);
  setText('app-tagline', app.tagline);
  setText('app-description', app.description);
  $('app-features').replaceChildren(...app.features.map((f) => el('li', { text: f })));
  $('app-usage').replaceChildren(...app.usageSteps.map((s) => el('li', { text: s })));
  setText('spec-version', app.version);
  setText('spec-platform', app.platform);
  setText('spec-size', app.fileSize);
  setText('spec-updated', formatDate(app.updatedAt));
  setText('spec-license', app.license);
  setText('spec-downloads', `${(app.downloads ?? 0).toLocaleString('ja-JP')} 回`);
  // サーバーで数えてから GitHub Releases へ転送する(src/routes/pages.ts)
  $('download-link').href = safeUrl(app.downloadUrl) === '#' ? '#' : `${appPath(app.slug)}/download`;
  $('repo-link').href = safeUrl(app.repoUrl);
  $('repo-link').textContent = app.repoUrl.replace(/^https?:\/\/(www\.)?github\.com\//, '');
  $('releases-link').href = safeUrl(app.repoUrl ? `${app.repoUrl.replace(/\/$/, '')}/releases` : '#');

  const shot = safeUrl(app.screenshotUrl);
  if (shot !== '#') {
    const img = $('screenshot-img');
    img.addEventListener('error', () => ($('screenshot').hidden = true), { once: true });
    img.src = shot;
    img.alt = `${app.name} のスクリーンショット`;
    $('screenshot').hidden = false;
  }
}

/* ---------- 投稿フォーム ---------- */

function renderTypePills() {
  $('type-pills').replaceChildren(
    ...Object.entries(COMMENT_TYPES).map(([key, t]) =>
      el('button', {
        type: 'button',
        class: 'pill',
        'aria-pressed': String(state.formType === key),
        text: t.label,
        onclick: () => {
          state.formType = key;
          renderTypePills();
        },
      }),
    ),
  );
  $('comment-body').placeholder = COMMENT_TYPES[state.formType].placeholder;
}

function setMessage(text, kind = '') {
  const m = $('form-message');
  m.textContent = text;
  m.className = `form-message ${kind}`;
}

async function setupTurnstile() {
  const { turnstileSiteKey } = await api('/api/config');
  // api.js は async で読み込むので、使えるようになるまで待つ
  for (let i = 0; i < 50 && !window.turnstile; i++) await new Promise((r) => setTimeout(r, 100));
  if (!window.turnstile) {
    setMessage('スパム対策の読み込みに失敗しました。ページを再読み込みしてください。', 'error');
    return;
  }
  state.turnstileWidgetId = window.turnstile.render('#turnstile', { sitekey: turnstileSiteKey, language: 'ja' });
}

async function onSubmit(e) {
  e.preventDefault();
  const body = $('comment-body').value.trim();
  if (!body) return setMessage('内容を入力してください。', 'error');

  const token = window.turnstile && state.turnstileWidgetId !== null ? window.turnstile.getResponse(state.turnstileWidgetId) : '';
  if (!token) return setMessage('スパム対策の確認が終わるまでお待ちください。', 'error');

  const btn = $('submit-btn');
  btn.disabled = true;
  setMessage('送信中…');
  try {
    await api(`/api/apps/${encodeURIComponent(slug)}/comments`, {
      method: 'POST',
      json: { type: state.formType, body, turnstileToken: token },
    });
    $('comment-body').value = '';
    $('char-count').textContent = '0';
    setMessage('送信しました。ありがとうございます！', 'success');
    await loadComments();
  } catch (err) {
    setMessage(errorMessage(err), 'error');
  } finally {
    btn.disabled = false;
    if (window.turnstile && state.turnstileWidgetId !== null) window.turnstile.reset(state.turnstileWidgetId);
  }
}

/* ---------- コメント一覧 ---------- */

function renderTabs() {
  const defs = [['all', 'すべて'], ...Object.entries(COMMENT_TYPES).map(([k, t]) => [k, t.label])];
  $('filter-tabs').replaceChildren(
    ...defs.map(([key, label]) =>
      el(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'tab',
          'aria-selected': String(state.filter === key),
          onclick: () => {
            state.filter = key;
            renderTabs();
            renderComments();
          },
        },
        label,
        el('span', { class: 'count', text: String(state.counts[key] ?? 0) }),
      ),
    ),
  );
}

function commentItem(c) {
  return el(
    'article',
    { class: 'comment' },
    el('div', { class: 'comment-meta' }, typeTag(c.type), el('span', { text: '匿名' }), el('span', { text: formatDate(c.createdAt, true) })),
    el('p', { class: 'comment-body', text: c.body }),
    c.reply ? el('div', { class: 'reply' }, el('span', { class: 'reply-label', text: '開発者からの返信' }), el('p', { text: c.reply })) : null,
  );
}

function renderComments() {
  const list = state.comments.filter((c) => state.filter === 'all' || c.type === state.filter);
  $('comment-list').replaceChildren(...(list.length ? list.map(commentItem) : [el('p', { class: 'empty', text: 'まだ投稿はありません。' })]));
}

async function loadComments() {
  const { comments, counts } = await api(`/api/apps/${encodeURIComponent(slug)}/comments`);
  state.comments = comments;
  state.counts = counts;
  renderTabs();
  renderComments();
}

/* ---------- 起動 ---------- */

async function main() {
  if (legacyUrl) return;
  if (!slug) {
    $('load-error').hidden = false;
    return;
  }
  try {
    const { app } = await api(`/api/apps/${encodeURIComponent(slug)}`);
    renderApp(app);
    $('detail').hidden = false;
    $('feedback').hidden = false;
  } catch {
    $('load-error').hidden = false;
    return;
  }

  renderTypePills();
  $('comment-body').addEventListener('input', (e) => {
    $('char-count').textContent = String(e.target.value.length);
  });
  $('comment-form').addEventListener('submit', onSubmit);

  await Promise.all([
    loadComments().catch(() => $('comment-list').replaceChildren(el('p', { class: 'empty', text: 'コメントを読み込めませんでした。' }))),
    setupTurnstile().catch(() => setMessage('スパム対策の読み込みに失敗しました。', 'error')),
  ]);
}

main();
