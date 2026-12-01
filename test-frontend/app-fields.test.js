import { describe, expect, it } from 'vitest';
import { publishIssues } from '../public/js/app-fields.js';

/** 公開前チェックが OK になる、中身のそろったアプリ */
const ready = () => ({
  slug: 'monthly-report-creater',
  name: 'MonthlyReportCreater',
  tagline: '毎月のExcelレポートをZIPにまとめる',
  description: '概要です',
  features: ['機能A'],
  usageSteps: ['手順1'],
  version: 'v0.1.0',
  platform: 'Windows 10 / 11',
  language: 'Rust',
  fileSize: '2.4 MB',
  license: '',
  downloadUrl: 'https://github.com/u/r/releases/latest',
  repoUrl: 'https://github.com/u/r',
  screenshotUrl: '',
});

describe('publishIssues: 管理画面の公開前チェック', () => {
  it('中身がそろっていれば要対応なし(1クリックで公開できる)', () => {
    expect(publishIssues(ready())).toEqual([]);
  });

  it('ライセンス・スクリーンショットなど任意項目は空でもよい', () => {
    expect(publishIssues({ ...ready(), license: '', screenshotUrl: '', fileSize: '', repoUrl: '' })).toEqual([]);
  });

  it('必須項目(キャッチコピー・概要・ダウンロードURL・バージョン)の抜けを挙げる', () => {
    const issues = publishIssues({ ...ready(), tagline: '', description: '', downloadUrl: '', version: '' });
    expect(issues).toEqual(['キャッチコピーが空です', '概要が空です', 'ダウンロードURLが未設定です', 'バージョンが空です']);
  });

  it('仮の文字「[…]」が残っている項目を短い名前で挙げる', () => {
    const issues = publishIssues({
      ...ready(),
      tagline: '[キャッチコピー：一言で何ができるか]',
      version: '[v0.0.0]',
      features: ['機能A', '[機能2]'],
    });
    expect(issues).toEqual(['仮の文字「[…]」が残っています: キャッチコピー、バージョン、主な機能']);
  });

  it('初期データ(0002_seed.sql)の下書きは公開前チェックで止まる', () => {
    const seed = {
      slug: 'zip-tool',
      name: 'Zipファイル化アプリ',
      tagline: '[キャッチコピー：一言で何ができるか]',
      description: '[アプリの説明。作った理由、何ができるか、どんな人向けか]',
      features: ['[機能1]', '[機能2]', '[機能3]'],
      usageSteps: ['ダウンロードしたファイルを展開する', '[手順2]', '[手順3]'],
      version: '[v0.0.0]',
      platform: '[Windows 10 / 11]',
      language: '[使用言語]',
      fileSize: '[00 MB]',
      license: '[MIT など]',
      downloadUrl: 'https://github.com/[user]/[repository]/releases/latest',
      repoUrl: 'https://github.com/[user]/[repository]',
      screenshotUrl: '',
    };
    const issues = publishIssues(seed);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain('キャッチコピー');
    expect(issues[0]).toContain('ダウンロードURL');
  });

  it('角括弧を含んでも中身が空の "[]" は仮の文字とみなさない', () => {
    expect(publishIssues({ ...ready(), description: '配列は [] で表す' })).toEqual([]);
  });
});
