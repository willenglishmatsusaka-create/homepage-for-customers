-- 見本の2店。demo = 1 なので、外部の設定がなくても見本の数字でレポートを作れる。
-- 本番で使うときは demo を 0 にし、cf_site_tag などを入れる（README の「お店を追加する」）。
INSERT INTO sites (slug, name, owner_name, owner_email, url, gsc_property, ae_dataset, booking_slug, domain_expires, demo)
VALUES
  ('bien-manger', 'BIEN MANGER', 'BIEN MANGER 御中', 'owner@example.com', 'https://bien-manger.jp/', 'sc-domain:bien-manger.jp', 'bien_manger_events', NULL, '2027-08-20', 1),
  ('will-english', 'Will English School', '竹内様', 'owner@example.com', 'https://willenglishschool.com/', 'sc-domain:willenglishschool.com', NULL, 'demo-salon', NULL, 1);
