-- お店を追加するときのひな形。値を書き換えてから実行する:
--   npx wrangler d1 execute atsurae-report --remote --file seed/new-site-template.sql
INSERT INTO sites (slug, name, owner_name, owner_email, url, cf_site_tag, gsc_property, ae_dataset, booking_slug, domain_expires)
VALUES (
  'shop-slug',                     -- 英小文字とハイフン
  'お店の名前',
  '〇〇様',
  'owner@example.com',
  'https://example.jp/',
  'Web Analytics のサイトタグ',     -- 使わなければ NULL
  'sc-domain:example.jp',          -- Search Console のプロパティ。使わなければ NULL
  NULL,                            -- クリック計測のデータセット名
  NULL,                            -- 予約システムの slug
  NULL                             -- .jp などで期限を自動で取れないときは 'YYYY-MM-DD'
);
