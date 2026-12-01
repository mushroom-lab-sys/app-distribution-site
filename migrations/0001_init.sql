-- アプリ
CREATE TABLE apps (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT    NOT NULL UNIQUE,          -- URL用ID(例: zip-tool)
  name         TEXT    NOT NULL,
  tagline      TEXT    NOT NULL DEFAULT '',      -- 一言説明
  description  TEXT    NOT NULL DEFAULT '',      -- 概要
  features     TEXT    NOT NULL DEFAULT '[]',    -- 主な機能(JSON配列)
  usage_steps  TEXT    NOT NULL DEFAULT '[]',    -- 使い方(JSON配列)
  version      TEXT    NOT NULL DEFAULT '',
  platform     TEXT    NOT NULL DEFAULT '',      -- 対応OS
  language     TEXT    NOT NULL DEFAULT '',      -- 使用言語
  file_size    TEXT    NOT NULL DEFAULT '',
  license      TEXT    NOT NULL DEFAULT '',
  download_url TEXT    NOT NULL DEFAULT '',      -- GitHub Releases の URL
  repo_url     TEXT    NOT NULL DEFAULT '',      -- GitHub リポジトリの URL
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- 匿名コメント
CREATE TABLE comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id      INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  type        TEXT    NOT NULL CHECK (type IN ('impression', 'bug', 'request')), -- 感想/バグ報告/改善要望
  body        TEXT    NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  reply       TEXT,                               -- 開発者からの返信(NULL=未返信)
  replied_at  TEXT,
  ip_hash     TEXT    NOT NULL,                   -- 連投制限用。生のIPは保存しない
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_comments_app_created ON comments (app_id, created_at DESC);
CREATE INDEX idx_comments_ip_created  ON comments (ip_hash, created_at);
