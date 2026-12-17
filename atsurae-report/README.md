# ATSURAE 月次レポート

お店のホームページの様子を毎月まとめ、店主にメールで届ける仕組みです。あわせて、10分ごとにお店のサイトが開けるかを確認し、止まったらすぐに ATSURAE に知らせます。

## 毎月の流れ

| いつ | 何が起きるか | ATSURAE の作業 |
|---|---|---|
| 10分ごと | 全店のサイトが開けるか確認。2回続けて開けなければ「停止」メール、戻れば「復旧」メール | 停止メールが来たときだけ対応 |
| 毎月3日 9:00 | 先月分の数字を集めて、お店ごとの下書きを作る。「下書きができました」メールが届く | — |
| その後 | 管理画面 `/admin/` で、自動の「気づき」を見ながら一言コメントを書き、「お店に送る」 | 1店 5〜10分 |

Search Console の数字は2〜3日遅れて確定するため、作成は1日ではなく3日にしています。

## レポートの中身

1. 今月のひとこと（ATSURAE が書く）
2. 数字のまとめ：訪問数、ページを見た回数、Google 検索での表示回数とクリック、予約や LINE のボタンが押された回数、予約件数。それぞれ先月比つき
3. Google で検索されたことば（上位10件、表示回数・クリック・平均順位）
4. どこから・どのページを：端末、参照元（Google、Instagram など）、よく見られたページ、国・地域
5. ボタンが押された回数（予約・電話・地図・LINE・Instagram など）
6. 予約（予約システムを使うお店だけ）：来店数、キャンセル率、曜日ごと、時間帯ごと、人気のメニュー
7. サイトの健康：稼働率と停止回数、ドメインの期限、SSL、スマホでの表示速度

取れない数字（未設定・取得失敗）は、その欄に「設定がまだです」などと出し、ほかの欄はそのまま作ります。

### 自動の「気づき」

管理画面には、コメントの材料になる気づきが自動で並びます（お店には見えません）。「使う」を押すとコメント欄に入ります。

- 訪問数や検索の表示回数が大きく増えた・減った
- 「あと少しで上位」に入れる検索のことば（表示が多いのに4〜15位）
- スマホからの訪問の割合、海外からの訪問の割合、Instagram からの流入
- 予約ボタンを押す人の割合が低い
- キャンセル率が高い、曜日の偏り
- 表示が遅い、サイトが止まっていた、ドメインの期限が近い

## 数字の取得先

| 取得先 | 必要な設定 | 費用 |
|---|---|---|
| Cloudflare Web Analytics（訪問数・ページ・国・端末・参照元） | `CF_ACCOUNT_ID`、`CF_API_TOKEN`、お店ごとの `cf_site_tag` | 無料 |
| Analytics Engine（ボタンのクリック） | 同じトークン、お店ごとの `ae_dataset` | ほぼ無料 |
| Google Search Console | `GOOGLE_SA_JSON`、お店ごとの `gsc_property` | 無料 |
| 予約システム | `BOOKING_DB` の結び付け、お店ごとの `booking_slug` | 無料 |
| PageSpeed Insights | `PSI_API_KEY`（キーなしだと回数制限ですぐ止まる） | 無料 |
| 稼働確認 | なし | 無料 |
| ドメインの期限 | .com などは自動（RDAP）。.jp は `domain_expires` に手で入れる | 無料 |
| メール（Resend） | `RESEND_API_KEY`、送信元ドメインの認証 | 月3,000通まで無料 |

## 最初の準備（1回だけ）

```sh
cd atsurae-report
npx wrangler d1 create atsurae-report          # 出てきた database_id を wrangler.jsonc の DB に書く
# BOOKING_DB には、予約システムの database_id を書く（予約システムを使わないなら BOOKING_DB の行を消す）
npx wrangler d1 migrations apply atsurae-report --remote

npx wrangler secret put ADMIN_TOKEN       # 管理画面の合言葉（長めのものを）
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put CF_API_TOKEN      # 権限: Account > Account Analytics > Read
npx wrangler secret put GOOGLE_SA_JSON    # 下の「Search Console」で作る鍵の JSON をまるごと
npx wrangler secret put PSI_API_KEY
npx wrangler deploy
```

`wrangler.jsonc` の `CF_ACCOUNT_ID`、`PUBLIC_URL`、`ADMIN_EMAIL`、`MAIL_FROM` も書き換えます。

### Search Console のサービスアカウント

1. Google Cloud で新しいプロジェクトを作り、「Google Search Console API」と「PageSpeed Insights API」を有効にする
2. 「サービスアカウント」を作り、鍵（JSON）を発行する → `GOOGLE_SA_JSON` に登録
3. 同じプロジェクトで API キーを作る（PageSpeed Insights API だけに制限）→ `PSI_API_KEY` に登録

## お店を追加する（1店 15分ほど）

1. **アクセス解析**：Cloudflare の「Web Analytics」でお店のサイトを追加し、サイトタグを控える（Cloudflare で公開しているサイトなら、ワンクリックで有効にできる）
2. **Search Console**：お店のサイトを Search Console に登録し、「設定 → ユーザーと権限」で、サービスアカウントのメールアドレスを「制限付き」で追加する（お店の Google アカウントで登録した場合は、店主にこの操作をお願いする）
3. **ボタンの計測**：サイトのボタンに `data-track="reserve_click"` などを付ける（BIEN MANGER のサイトと同じ仕組み）。Analytics Engine を有効にし、データセット名を控える
4. `seed/new-site-template.sql` を書き換えて実行する
   ```sh
   npx wrangler d1 execute atsurae-report --remote --file seed/new-site-template.sql
   ```
5. 管理画面で「下書きを作る」を押し、先月分ができるか確かめる

ボタンの名前は `reserve_click`（予約）、`tel_click`（電話）、`map_click`（地図）、`line_click`（LINE）、`instagram_click`、`trial_click`（体験申し込み）、`mail_click` を使うと、レポートで日本語の名前になります。

## 手元で試す

```sh
cd atsurae-report
echo "ADMIN_TOKEN=dev-admin-token" > .dev.vars
npx wrangler d1 migrations apply atsurae-report --local
npx wrangler d1 execute atsurae-report --local --file seed/demo.sql   # 見本の2店（BIEN MANGER、Will English School）
npx wrangler dev --test-scheduled
```

`http://localhost:8787/admin/` を開き、合言葉 `dev-admin-token` で入って「下書きを作る」を押します。見本のお店（`demo = 1`）は、外部の設定がなくても見本の数字でレポートを作ります。メールは、`RESEND_API_KEY` がなければログに出るだけです。

毎月の作成を試すには `curl "http://localhost:8787/__scheduled?cron=0+0+3+*+*"`、稼働確認を試すには `curl "http://localhost:8787/__scheduled?cron=*/10+*+*+*+*"` を実行します。

## 個人情報について

- レポートの Web 版（`/r/…`）は、送信済みのものだけが推測できない URL で開けます。検索エンジンには載せません
- 予約の集計は件数だけを使い、お客様の名前や連絡先はレポートに出しません
- 稼働確認の記録は100日で自動的に消えます
