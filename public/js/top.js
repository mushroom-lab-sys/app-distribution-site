import { api, appPath, el, formatDate } from './common.js';

const FILE_ICON =
  '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#2457C5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>';

function appCard(app) {
  const icon = el('span', { class: 'app-icon' });
  icon.innerHTML = FILE_ICON; // 固定のSVGのみ。ユーザー入力は入れない

  const meta = [app.version, app.platform].filter(Boolean).join(' · ');
  return el(
    'a',
    { class: 'app-card', href: appPath(app.slug) },
    el('div', { class: 'app-card-head' }, icon, el('div', {}, el('span', { class: 'app-card-name', text: app.name }), el('span', { class: 'mono muted', style: 'font-size:13px', text: meta }))),
    el('p', { text: app.tagline }),
    el('div', { class: 'chips' }, app.language ? el('span', { class: 'chip', text: app.language }) : null, el('span', { class: 'chip', text: 'ソース公開' })),
    el('div', { class: 'app-card-foot' }, el('span', { class: 'muted', text: `更新日 ${formatDate(app.updated_at)}` }), el('span', { class: 'more', text: '詳細を見る →' })),
  );
}

function placeholderCard() {
  return el('div', { class: 'placeholder-card' }, el('strong', { text: '次のアプリを準備中' }), el('span', { style: 'font-size:13px', text: '公開したらここに追加されます' }));
}

/* ---------- ダウンロード数(総数 + ランキング) ---------- */

const formatCount = (n) => n.toLocaleString('ja-JP');

function renderDownloads(apps) {
  const total = apps.reduce((sum, a) => sum + (a.downloads || 0), 0);
  document.getElementById('total-downloads').textContent = formatCount(total);
  document.getElementById('total-note').textContent = apps.length ? `公開中の ${apps.length} 個のアプリの合計` : '';

  const list = document.getElementById('ranking');
  if (!apps.length) {
    list.replaceChildren(el('li', { class: 'empty', text: '公開中のアプリはまだありません。' }));
    return;
  }

  // 多い順。同数は名前順で、順位は同じにする(1, 1, 3 …)
  const sorted = [...apps].sort((a, b) => b.downloads - a.downloads || a.name.localeCompare(b.name, 'ja'));
  const max = sorted[0].downloads;
  let rank = 0;
  list.replaceChildren(
    ...sorted.map((a, i) => {
      if (i === 0 || a.downloads !== sorted[i - 1].downloads) rank = i + 1;
      const pct = max > 0 ? (a.downloads / max) * 100 : 0;
      return el(
        'li',
        { class: 'ranking-row' },
        el('span', { class: `ranking-rank${rank <= 3 && a.downloads > 0 ? ' is-top' : ''}`, text: `${rank}位` }),
        el(
          'div',
          { class: 'ranking-body' },
          el('a', { class: 'ranking-name', href: appPath(a.slug), text: a.name }),
          el('div', { class: 'ranking-track', 'aria-hidden': 'true' }, a.downloads > 0 ? el('span', { class: 'ranking-bar', style: `width:${pct}%` }) : null),
        ),
        el('span', { class: 'ranking-value', text: `${formatCount(a.downloads)} 回` }),
      );
    }),
  );
}

async function main() {
  const grid = document.getElementById('app-grid');
  try {
    const { apps } = await api('/api/apps');
    renderDownloads(apps);
    grid.replaceChildren(...apps.map(appCard), placeholderCard());
  } catch {
    document.getElementById('ranking').replaceChildren(el('li', { class: 'empty', text: 'ダウンロード数を読み込めませんでした。' }));
    grid.replaceChildren(el('p', { class: 'empty', text: 'アプリ一覧を読み込めませんでした。' }));
  }
}

main();
