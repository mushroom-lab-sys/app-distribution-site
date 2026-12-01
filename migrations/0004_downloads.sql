-- ダウンロード数の集計(/apps/:slug/download を経由して GitHub Releases へ転送した回数)
-- 同じ人(IPハッシュ)・同じアプリ・同じ日(UTC)の重複は1回と数える。生のIPは保存しない
CREATE TABLE downloads (
  app_id     INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  ip_hash    TEXT    NOT NULL,
  day        TEXT    NOT NULL,                    -- UTC の日付 YYYY-MM-DD
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (app_id, ip_hash, day)
);
