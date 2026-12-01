// 共通処理。ユーザーが入力した文字列は必ず textContent で表示する(innerHTMLを使わない)

export const COMMENT_TYPES = {
  impression: { label: '感想', placeholder: '使ってみた感想をお聞かせください' },
  bug: { label: 'バグ報告', placeholder: '発生した状況・手順・OSなどを書いてもらえると助かります' },
  request: { label: '改善要望', placeholder: 'あったら嬉しい機能や改善点を教えてください' },
};

export const ERROR_MESSAGES = {
  invalid_type: '種類を選んでください。',
  invalid_body: '内容は1〜1000文字で入力してください。',
  turnstile_failed: 'スパム対策の確認に失敗しました。もう一度お試しください。',
  too_many_requests: '連続で投稿できません。少し時間をおいてお試しください。',
  not_found: '見つかりませんでした。',
  forbidden: '権限がありません。',
  invalid_reply: '返信は1〜2000文字で入力してください。',
  invalid_app: '入力内容に誤りがあります。',
  slug_taken: 'このURL用ID(slug)はすでに使われています。',
};

/** 管理画面: ENV_LABEL が設定されていれば(npm run admin)、画面上部に警告の帯を出す */
export async function showEnvBanner() {
  try {
    const { envLabel } = await api('/api/config');
    if (!envLabel) return;
    document.body.prepend(el('div', { class: 'env-banner', role: 'note', text: `${envLabel}: ここでの変更は公開中のサイトにすぐ反映されます` }));
  } catch {
    // 帯は補助表示なので、取得できなくても管理画面はそのまま使う
  }
}

/** アプリ詳細ページのURL */
export function appPath(slug) {
  return `/apps/${encodeURIComponent(slug)}`;
}

/** APIを呼ぶ。失敗時は { error } を持つ Error を投げる */
export async function api(path, options = {}) {
  const init = { ...options, headers: { Accept: 'application/json', ...(options.headers || {}) } };
  if (options.json !== undefined) {
    init.body = JSON.stringify(options.json);
    init.headers['Content-Type'] = 'application/json';
    delete init.json;
  }
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `http_${res.status}`);
    err.code = data.error || `http_${res.status}`;
    err.field = data.field;
    throw err;
  }
  return data;
}

export function errorMessage(err) {
  return ERROR_MESSAGES[err && err.code] || 'エラーが発生しました。時間をおいて再度お試しください。';
}

/** 要素を作る小さなヘルパー。children の文字列はテキストノードになる */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** D1の datetime('now')(UTC, 'YYYY-MM-DD HH:MM:SS')を日本時間で表示する */
export function formatDate(value, withTime = false) {
  if (!value) return '';
  const d = new Date(value.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function typeTag(type) {
  const t = COMMENT_TYPES[type];
  return el('span', { class: `tag tag-${type}`, text: t ? t.label : type });
}

/** http(s) のURLだけを許可する(javascript: などを防ぐ) */
export function safeUrl(url) {
  if (!url || url === '#') return '#';
  try {
    const u = new URL(url, location.origin);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '#';
  } catch {
    return '#';
  }
}
