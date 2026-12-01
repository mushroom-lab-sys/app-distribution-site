-- 最初のアプリ(下書き)。[ ] の部分は管理画面の「アプリ管理」で実際の内容に書き換えてから公開する
INSERT INTO apps (slug, name, tagline, description, features, usage_steps, version, platform, language, file_size, license, download_url, repo_url, is_published)
VALUES (
  'zip-tool',
  'Zipファイル化アプリ',
  '[キャッチコピー：一言で何ができるか]',
  '[アプリの説明。作った理由、何ができるか、どんな人向けか]',
  '["[機能1]", "[機能2]", "[機能3]"]',
  '["ダウンロードしたファイルを展開する", "[手順2]", "[手順3]"]',
  '[v0.0.0]',
  '[Windows 10 / 11]',
  '[使用言語]',
  '[00 MB]',
  '[MIT など]',
  'https://github.com/[user]/[repository]/releases/latest',
  'https://github.com/[user]/[repository]',
  0  -- 非公開(下書き)
);
