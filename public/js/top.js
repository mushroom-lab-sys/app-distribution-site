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

  const chart = document.getElementById('ranking');
  if (!apps.length) {
    chart.replaceChildren(el('p', { class: 'empty', text: '公開中のアプリはまだありません。' }));
    return;
  }
  renderBarChart(chart, apps, total);
}

/** 横軸の目盛り: 最大値を 1・2・5 × 10^n の刻みで切り上げ、4区間前後にする */
function niceScale(max) {
  if (max <= 0) return { max: 4, step: 1 };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw));
  return { max: Math.ceil(max / step) * step, step };
}

/** アプリ別ダウンロード数の横棒グラフ(多い順)。値は文字でも表示し、色・長さだけに頼らない */
function renderBarChart(chart, apps, total) {
  // 多い順。同数は名前順で、順位は同じにする(1, 1, 3 …)
  const sorted = [...apps].sort((a, b) => b.downloads - a.downloads || a.name.localeCompare(b.name, 'ja'));
  const scale = niceScale(sorted[0].downloads);
  const ticks = [];
  for (let v = 0; v <= scale.max; v += scale.step) ticks.push(v);
  const pos = (v) => (v / scale.max) * 100;

  const tooltip = el('div', { class: 'bar-tooltip', role: 'tooltip', hidden: true });
  const gridLines = () => ticks.map((t) => el('span', { class: `bar-grid${t === 0 ? ' is-base' : ''}`, style: `left:${pos(t)}%`, 'aria-hidden': 'true' }));

  let rank = 0;
  const rows = sorted.map((a, i) => {
    if (i === 0 || a.downloads !== sorted[i - 1].downloads) rank = i + 1;
    const share = total > 0 ? Math.round((a.downloads / total) * 100) : 0;
    const summary = `${rank}位 ${a.name}: ${formatCount(a.downloads)} 回(全体の ${share}%)`;
    const area = el(
      'div',
      { class: 'bar-area' },
      ...gridLines(),
      a.downloads > 0 ? el('span', { class: 'bar', style: `width:${pos(a.downloads)}%`, 'aria-hidden': 'true' }) : null,
      el('span', { class: 'bar-value', style: `left:${pos(a.downloads)}%`, text: `${formatCount(a.downloads)} 回` }),
    );
    const row = el(
      'div',
      { class: 'bar-row', role: 'listitem', tabindex: 0, 'aria-label': summary },
      el('span', { class: `bar-rank${rank <= 3 && a.downloads > 0 ? ' is-top' : ''}`, text: `${rank}位` }),
      el('a', { class: 'bar-label', href: appPath(a.slug), title: a.name, text: a.name, tabindex: -1 }),
      el('div', { class: 'bar-plot' }, area),
    );
    const show = () => {
      tooltip.textContent = summary;
      tooltip.hidden = false;
      // 棒の先端の上に出す。はみ出す場合はグラフ内に収める
      const chartBox = chart.getBoundingClientRect();
      const areaBox = area.getBoundingClientRect();
      const x = areaBox.left - chartBox.left + (areaBox.width * pos(a.downloads)) / 100;
      const half = tooltip.offsetWidth / 2;
      tooltip.style.left = `${Math.min(Math.max(x, half), chartBox.width - half)}px`;
      tooltip.style.top = `${areaBox.top - chartBox.top - tooltip.offsetHeight - 6}px`;
      row.classList.add('is-active');
    };
    const hide = () => {
      tooltip.hidden = true;
      row.classList.remove('is-active');
    };
    row.addEventListener('mouseenter', show);
    row.addEventListener('mouseleave', hide);
    row.addEventListener('focus', show);
    row.addEventListener('blur', hide);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') location.href = appPath(a.slug);
    });
    return row;
  });

  // 横軸の目盛りの数値
  const axis = el(
    'div',
    { class: 'bar-axis', 'aria-hidden': 'true' },
    el('span'),
    el('span'),
    el('div', { class: 'bar-plot' }, el('div', { class: 'bar-area' }, ...ticks.map((t) => el('span', { class: 'bar-tick', style: `left:${pos(t)}%`, text: formatCount(t) })))),
  );

  chart.replaceChildren(el('div', { class: 'bar-rows', role: 'list', 'aria-label': 'アプリ別ダウンロード数(多い順)' }, ...rows), axis, tooltip);
}

async function main() {
  const grid = document.getElementById('app-grid');
  try {
    const { apps } = await api('/api/apps');
    renderDownloads(apps);
    grid.replaceChildren(...apps.map(appCard), placeholderCard());
  } catch {
    document.getElementById('ranking').replaceChildren(el('p', { class: 'empty', text: 'ダウンロード数を読み込めませんでした。' }));
    grid.replaceChildren(el('p', { class: 'empty', text: 'アプリ一覧を読み込めませんでした。' }));
  }
}

main();
