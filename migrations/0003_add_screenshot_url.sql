-- スクリーンショット / 操作GIF の画像URL(GitHub や R2 に置いた画像。空文字=なし)
ALTER TABLE apps ADD COLUMN screenshot_url TEXT NOT NULL DEFAULT '';
