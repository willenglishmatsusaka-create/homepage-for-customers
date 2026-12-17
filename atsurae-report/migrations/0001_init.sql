-- 月次レポートの表。お店ごとの設定、稼働確認の記録、毎月のレポートを持つ。

CREATE TABLE sites (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,             -- 識別名（例: bien-manger）
  name TEXT NOT NULL,                    -- お店の名前
  owner_name TEXT,                       -- 宛名（例: 山田様）
  owner_email TEXT NOT NULL,             -- レポートの送り先
  url TEXT NOT NULL,                     -- サイトのトップ（稼働確認と表示速度の測定に使う）
  cf_site_tag TEXT,                      -- Cloudflare Web Analytics のサイトタグ
  gsc_property TEXT,                     -- Search Console のプロパティ（例: sc-domain:example.jp）
  ae_dataset TEXT,                       -- クリック計測の Analytics Engine データセット名
  booking_slug TEXT,                     -- 予約システムの店の slug（使っていなければ空）
  domain_expires TEXT,                   -- ドメインの期限 'YYYY-MM-DD'（自動で取れない .jp などは手で入れる）
  demo INTEGER NOT NULL DEFAULT 0,       -- 1 = 見本の数字でレポートを作る（設定前の確認用）
  active INTEGER NOT NULL DEFAULT 1,
  fail_count INTEGER NOT NULL DEFAULT 0, -- 稼働確認で続けて失敗した回数
  down_since TEXT,                       -- 止まっていると判断した時刻（UTC）
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 稼働確認の結果（10分ごと）。100日より古いものは自動で消す
CREATE TABLE checks (
  site_id INTEGER NOT NULL REFERENCES sites(id),
  at TEXT NOT NULL,                      -- UTC 'YYYY-MM-DD HH:MM:SS'
  ok INTEGER NOT NULL,
  status INTEGER,
  ms INTEGER
);
CREATE INDEX checks_by_site ON checks (site_id, at);

-- 止まっていた時間の記録
CREATE TABLE incidents (
  id INTEGER PRIMARY KEY,
  site_id INTEGER NOT NULL REFERENCES sites(id),
  started_at TEXT NOT NULL,              -- UTC
  ended_at TEXT,                         -- UTC。まだ止まっていれば空
  detail TEXT
);

CREATE TABLE reports (
  id INTEGER PRIMARY KEY,
  site_id INTEGER NOT NULL REFERENCES sites(id),
  month TEXT NOT NULL,                   -- 'YYYY-MM'（対象の月）
  data_json TEXT NOT NULL,               -- 集めた数字
  hints_json TEXT NOT NULL DEFAULT '[]', -- コメントを書くための気づき（自動）
  comment TEXT,                          -- ATSURAE からの一言（手で書く）
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent')),
  token TEXT NOT NULL UNIQUE,            -- Web 版を開くための鍵
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at TEXT,
  UNIQUE (site_id, month)
);
