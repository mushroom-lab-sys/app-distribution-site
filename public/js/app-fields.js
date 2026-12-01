// アプリ情報の項目定義と、公開前チェック(DOM に依存しないので単体テストできる: test-frontend/)

/** フォームの文字列項目(input の id は f-<name>) */
export const TEXT_FIELDS = ['name', 'slug', 'tagline', 'description', 'version', 'platform', 'language', 'fileSize', 'license', 'downloadUrl', 'repoUrl', 'screenshotUrl'];
/** フォームの複数行項目(1行1項目) */
export const LIST_FIELDS = ['features', 'usageSteps'];
export const FIELD_LABELS = {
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

/** 仮の文字(例: "[キャッチコピー：…]")が残っていないか */
const PLACEHOLDER = /\[[^\]]+\]/;

/** ラベルから括弧書きの補足を除いた短い名前(例: "アプリ名(必須・…)" → "アプリ名") */
const shortLabel = (name) => (FIELD_LABELS[name] ?? name).replace(/[（(].*$/, '');

/** 公開してよい状態かを確認し、足りないものを返す(空配列なら公開できる) */
export function publishIssues(a) {
  const issues = [];
  if (!a.tagline) issues.push('キャッチコピーが空です');
  if (!a.description) issues.push('概要が空です');
  if (!a.downloadUrl) issues.push('ダウンロードURLが未設定です');
  if (!a.version) issues.push('バージョンが空です');
  const values = [
    ...TEXT_FIELDS.map((name) => [name, a[name] ?? '']),
    ...LIST_FIELDS.map((name) => [name, (a[name] ?? []).join('\n')]),
  ];
  const withPlaceholder = values.filter(([, v]) => PLACEHOLDER.test(v)).map(([name]) => shortLabel(name));
  if (withPlaceholder.length) issues.push(`仮の文字「[…]」が残っています: ${withPlaceholder.join('、')}`);
  return issues;
}
