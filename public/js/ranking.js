// ダウンロード数ランキングの計算(DOM に依存しないので単体テストできる: test-frontend/)

/** 横軸の目盛り: 最大値を 1・2・5 × 10^n の刻みで切り上げ、4区間前後にする */
export function niceScale(max) {
  if (max <= 0) return { max: 4, step: 1 };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw));
  return { max: Math.ceil(max / step) * step, step };
}

/** 目盛りの値の一覧(0 から max まで step 刻み) */
export function ticksOf(scale) {
  const ticks = [];
  for (let v = 0; v <= scale.max; v += scale.step) ticks.push(v);
  return ticks;
}

/** 多い順に並べて順位を付ける。同数は名前順で、順位は同じにする(1, 1, 3 …) */
export function rankApps(apps) {
  const sorted = [...apps].sort((a, b) => b.downloads - a.downloads || a.name.localeCompare(b.name, 'ja'));
  let rank = 0;
  return sorted.map((a, i) => {
    if (i === 0 || a.downloads !== sorted[i - 1].downloads) rank = i + 1;
    return { ...a, rank };
  });
}

/** 全体に占める割合(整数の %)。合計が 0 なら 0 */
export function sharePercent(count, total) {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}
