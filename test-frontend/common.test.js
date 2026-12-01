import { afterEach, describe, expect, it, vi } from 'vitest';
import { appPath, errorMessage, formatDate, safeUrl } from '../public/js/common.js';

describe('formatDate: D1 の UTC 日時を日本時間で表示', () => {
  it('UTC を 9時間進めた日本時間の日付にする(日付をまたぐ場合も)', () => {
    expect(formatDate('2026-12-01 03:00:00')).toBe('2026/12/01');
    expect(formatDate('2026-12-01 15:30:00')).toBe('2026/12/02');
  });

  it('時刻つきの表示', () => {
    expect(formatDate('2026-12-01 15:30:00', true)).toBe('2026/12/02 00:30');
  });

  it('空・不正な値はそのまま返す', () => {
    expect(formatDate('')).toBe('');
    expect(formatDate('not a date')).toBe('not a date');
  });
});

describe('safeUrl: http(s) 以外の URL を弾く', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('http / https はそのまま使う', () => {
    vi.stubGlobal('location', { origin: 'https://example.test' });
    expect(safeUrl('https://github.com/u/r')).toBe('https://github.com/u/r');
    expect(safeUrl('http://example.com/a')).toBe('http://example.com/a');
  });

  it('javascript: や data: は "#" にする(XSS 対策)', () => {
    vi.stubGlobal('location', { origin: 'https://example.test' });
    expect(safeUrl('javascript:alert(1)')).toBe('#');
    expect(safeUrl('JavaScript:alert(1)')).toBe('#');
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
  });

  it('空や "#" は "#"(サイトのトップに飛ばない)', () => {
    vi.stubGlobal('location', { origin: 'https://example.test' });
    expect(safeUrl('')).toBe('#');
    expect(safeUrl('#')).toBe('#');
    expect(safeUrl(undefined)).toBe('#');
  });
});

describe('appPath: アプリ詳細ページの URL', () => {
  it('/apps/<slug> にし、特殊な文字はエンコードする', () => {
    expect(appPath('monthly-report-creater')).toBe('/apps/monthly-report-creater');
    expect(appPath('a b/c')).toBe('/apps/a%20b%2Fc');
  });
});

describe('errorMessage: API のエラーコードを日本語にする', () => {
  it('既知のコードは対応する文言', () => {
    expect(errorMessage({ code: 'too_many_requests' })).toBe('連続で投稿できません。少し時間をおいてお試しください。');
    expect(errorMessage({ code: 'slug_taken' })).toBe('このURL用ID(slug)はすでに使われています。');
  });

  it('未知のコードや例外は汎用の文言', () => {
    expect(errorMessage({ code: 'something_else' })).toBe('エラーが発生しました。時間をおいて再度お試しください。');
    expect(errorMessage(undefined)).toBe('エラーが発生しました。時間をおいて再度お試しください。');
  });
});

describe('publicUrl: 管理画面から開く公開ページの URL', () => {
  it('管理サーバー(本番DB接続)では本番の URL にする', async () => {
    const { publicUrl } = await import('../public/js/common.js');
    expect(publicUrl('/apps/monthly-report-creater', 'https://app-distribution-site.mushroom-lab.workers.dev')).toBe(
      'https://app-distribution-site.mushroom-lab.workers.dev/apps/monthly-report-creater',
    );
  });

  it('設定がなければ同じサーバーのページ(ローカル開発・本番)', async () => {
    const { publicUrl } = await import('../public/js/common.js');
    expect(publicUrl('/')).toBe('/');
    expect(publicUrl('/apps/x', '')).toBe('/apps/x');
  });
});
