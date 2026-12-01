import { api, appPath, el, errorMessage, formatDate, showEnvBanner } from './common.js';

showEnvBanner();

// フォームの項目(input の id は f-<name>)
const TEXT_FIELDS = ['name', 'slug', 'tagline', 'description', 'version', 'platform', 'language', 'fileSize', 'license', 'downloadUrl', 'repoUrl', 'screenshotUrl'];
const LIST_FIELDS = ['features', 'usageSteps'];
const FIELD_LABELS = {
  name: 'アプリ名(必須・100文字以内)',
  slug: 'URL用ID(必須。半角英小文字・数字・ハイフン、64文字以内)',
  tagline: 'キャッチコピー(200文字以内)',
  description: '概要(5000文字以内)',
  features: '主な機能(30項目・各300文字以内)',
  usageSteps: '使い方(30項目・各300文字以内)',
  version: 'バージョン',
  platform: '対応OS',
  language: '使用言語',
  fileSize: 'ファイルサイズ',
  license: 'ライセンス',
  downloadUrl: 'ダウンロードURL(http:// か https:// で始まるURL)',
  repoUrl: 'リポジトリURL(http:// か https:// で始まるURL)',
  screenshotUrl: 'スクリーンショットのURL(http:// か https:// で始まるURL)',
};

const state = { apps: [], editingId: null };
const $ = (id) => document.getElementById(id);
const field = (name) => $(`f-${name}`);

function setMessage(text, kind = '') {
  const m = $('admin-message');
  m.textContent = text;
  m.className = `form-message ${kind}`;
}

/* ---------- 一覧 ---------- */

function appRow(a) {
  return el(
    'article',
    { class: `panel admin-comment${a.isPublished ? '' : ' is-draft'}` },
    el(
      'div',
      { class: 'comment-meta' },
      el('span', { class: a.isPublished ? 'tag tag-published' : 'tag tag-hidden', text: a.isPublished ? '公開中' : '非公開' }),
      el('span', { style: 'color:var(--ink);font-weight:700;font-size:16px', text: a.name }),
      el('span', { class: 'mono', style: 'font-size:12px', text: appPath(a.slug) }),
      a.version ? el('span', { class: 'mono', style: 'font-size:12px', text: a.version }) : null,
      el('span', { text: `更新日 ${formatDate(a.updatedAt)}` }),
      el('span', { text: `ダウンロード ${(a.downloads ?? 0).toLocaleString('ja-JP')} 回` }),
    ),
    a.tagline ? el('p', { class: 'comment-body', style: 'font-size:14px', text: a.tagline }) : null,
    el(
      'div',
      { class: 'admin-actions' },
      a.isPublished ? el('a', { class: 'btn btn-secondary', href: appPath(a.slug), target: '_blank', rel: 'noopener', text: '公開ページを開く' }) : null,
      el('button', {
        type: 'button',
        class: 'btn btn-secondary',
        text: a.isPublished ? '非公開にする' : '公開する',
        onclick: () => togglePublish(a),
      }),
      el('button', { type: 'button', class: 'btn btn-primary', text: '編集', onclick: () => openForm(a) }),
    ),
  );
}

async function load() {
  try {
    const { apps } = await api('/api/admin/apps');
    state.apps = apps;
    $('app-list').replaceChildren(...(apps.length ? apps.map(appRow) : [el('p', { class: 'empty', text: 'まだアプリがありません。「アプリを追加」から登録してください。' })]));
  } catch (err) {
    setMessage(errorMessage(err), 'error');
  }
}

async function togglePublish(a) {
  const next = !a.isPublished;
  if (next && !a.downloadUrl && !confirm('ダウンロードURLが未設定です。このまま公開しますか？')) return;
  try {
    await api(`/api/admin/apps/${a.id}`, { method: 'PATCH', json: { isPublished: next } });
    setMessage(next ? `「${a.name}」を公開しました。` : `「${a.name}」を非公開にしました。`, 'success');
    await load();
  } catch (err) {
    setMessage(errorMessage(err), 'error');
  }
}

/* ---------- 追加・編集フォーム ---------- */

function clearInvalid() {
  for (const name of [...TEXT_FIELDS, ...LIST_FIELDS]) field(name).removeAttribute('aria-invalid');
}

function openForm(a = null) {
  state.editingId = a ? a.id : null;
  $('form-title').textContent = a ? `「${a.name}」を編集` : 'アプリを追加';
  for (const name of TEXT_FIELDS) field(name).value = a ? a[name] ?? '' : '';
  for (const name of LIST_FIELDS) field(name).value = a ? (a[name] ?? []).join('\n') : '';
  field('isPublished').checked = a ? a.isPublished : false;
  updateSlugPreview();
  clearInvalid();
  setMessage('');
  $('app-form').hidden = false;
  $('app-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  field('name').focus({ preventScroll: true });
}

function closeForm() {
  $('app-form').hidden = true;
  state.editingId = null;
}

function updateSlugPreview() {
  $('slug-preview').textContent = field('slug').value.trim() || '…';
}

function readForm() {
  const data = {};
  for (const name of TEXT_FIELDS) data[name] = field(name).value.trim();
  for (const name of LIST_FIELDS) {
    data[name] = field(name)
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  data.isPublished = field('isPublished').checked;
  return data;
}

async function onSubmit(e) {
  e.preventDefault();
  clearInvalid();
  const data = readForm();
  const editing = state.editingId !== null;

  const btn = $('save-btn');
  btn.disabled = true;
  try {
    if (editing) {
      await api(`/api/admin/apps/${state.editingId}`, { method: 'PUT', json: data });
    } else {
      await api('/api/admin/apps', { method: 'POST', json: data });
    }
    closeForm();
    setMessage(editing ? `「${data.name}」を保存しました。` : `「${data.name}」を追加しました。`, 'success');
    await load();
  } catch (err) {
    if (err.code === 'invalid_app' && err.field && FIELD_LABELS[err.field]) {
      setMessage(`入力内容を確認してください: ${FIELD_LABELS[err.field]}`, 'error');
      const input = field(err.field);
      if (input) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
      }
    } else {
      if (err.code === 'slug_taken') field('slug').setAttribute('aria-invalid', 'true');
      setMessage(errorMessage(err), 'error');
    }
  } finally {
    btn.disabled = false;
  }
}

$('new-app-btn').addEventListener('click', () => openForm());
$('cancel-btn').addEventListener('click', closeForm);
$('app-form').addEventListener('submit', onSubmit);
field('slug').addEventListener('input', updateSlugPreview);
load();
