import { describe, expect, it } from 'vitest';
import { niceScale, rankApps, sharePercent, ticksOf } from '../public/js/ranking.js';

describe('niceScale: 横棒グラフの目盛り', () => {
  it('最大値を 1・2・5 刻みのきりのよい数に切り上げる', () => {
    expect(niceScale(128)).toEqual({ max: 150, step: 50 });
    expect(niceScale(47)).toEqual({ max: 60, step: 20 });
    expect(niceScale(1000)).toEqual({ max: 1000, step: 500 });
  });

  it('代表的な値で、最大値以上・4区間前後になる', () => {
    for (const max of [1, 3, 7, 10, 47, 99, 100, 128, 999, 1234, 50000]) {
      const s = niceScale(max);
      expect(s.max).toBeGreaterThanOrEqual(max);
      expect(Number.isInteger(s.step)).toBe(true);
      const intervals = s.max / s.step;
      expect(intervals).toBeGreaterThanOrEqual(1);
      expect(intervals).toBeLessThanOrEqual(5);
    }
  });

  it('全アプリが0回でも目盛りが崩れない', () => {
    expect(niceScale(0)).toEqual({ max: 4, step: 1 });
  });

  it('小さい値では刻みを1未満にしない(回数は整数)', () => {
    expect(niceScale(1)).toEqual({ max: 1, step: 1 });
    expect(niceScale(3).step).toBe(1);
  });
});

describe('ticksOf: 目盛りの値', () => {
  it('0 から最大値まで刻みごとに並べる', () => {
    expect(ticksOf({ max: 150, step: 50 })).toEqual([0, 50, 100, 150]);
    expect(ticksOf({ max: 4, step: 1 })).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('rankApps: 順位付け', () => {
  const app = (name, downloads) => ({ name, downloads, slug: name });

  it('多い順に並べ、1位から順位を付ける', () => {
    const ranked = rankApps([app('B', 47), app('A', 128), app('C', 0)]);
    expect(ranked.map((a) => [a.name, a.rank])).toEqual([
      ['A', 1],
      ['B', 2],
      ['C', 3],
    ]);
  });

  it('同じ回数は同じ順位にし、次の順位は飛ばす(1, 1, 3)', () => {
    const ranked = rankApps([app('い', 10), app('あ', 10), app('う', 5)]);
    expect(ranked.map((a) => [a.name, a.rank])).toEqual([
      ['あ', 1],
      ['い', 1],
      ['う', 3],
    ]);
  });

  it('元の配列は並べ替えない', () => {
    const apps = [app('B', 1), app('A', 2)];
    rankApps(apps);
    expect(apps.map((a) => a.name)).toEqual(['B', 'A']);
  });
});

describe('sharePercent: 全体に占める割合', () => {
  it('四捨五入した整数の % を返す', () => {
    expect(sharePercent(128, 175)).toBe(73);
    expect(sharePercent(47, 175)).toBe(27);
    expect(sharePercent(1, 3)).toBe(33);
  });

  it('合計が0なら0', () => {
    expect(sharePercent(0, 0)).toBe(0);
  });
});
