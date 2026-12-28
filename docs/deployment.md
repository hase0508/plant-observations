# GitHubとCloudflare Pagesの公開手順

現在は公開準備段階。GitHubへのpushとCloudflare Pagesへのデプロイは公開の承認を得てから行う。

## 1. 公開する内容

GitHubはアプリのソース、DBマイグレーション、Edge Functions、テスト、資料を管理する。Pagesは通常版の静的ファイルだけを配信する。Supabaseは認証、DB、ストレージ、サーバー処理を担当する。Pl@ntNetはSupabaseの識別処理から呼び出す。

通常版のブラウザが使用するのはSupabaseの公開用キー。Supabaseの秘密キーとPl@ntNetのキーはサーバー側で扱う。Git管理から `scripts/config.local.json`、`dist`、`supabase/.temp`、認証情報を除外する。

## 2. GitHub

公開前に `git diff --cached --stat` と `git ls-files` を確認する。著者名と公開用メールアドレスを設定し、初回コミットを作る。GitHubで空のリポジトリを作成し、接続先と公開範囲を確認してから `main` をpushする。公開リポジトリの作成時にはライセンスの選択も確認する。

## 3. Cloudflare Pages

Cloudflareのアカウントを作成し、Workers & PagesからPagesのGit連携を選ぶ。GitHubへのアクセスは対象リポジトリに限定する。初回のデプロイで公開URLが発行されるため、以下の設定を確認してから実行する。

| 項目 | 設定 |
| --- | --- |
| プロジェクト名候補 | plant-observations |
| 本番ブランチ | main |
| フレームワーク | None |
| ルート | リポジトリ直下 |
| ビルドコマンド | `node scripts/build-pages.mjs` |
| 出力先 | `dist` |
| Node.js | 22以上 |
| 環境変数 | `SUPABASE_URL` と `SUPABASE_PUBLISHABLE_KEY` |

設定値はSupabaseのConnect画面で取得する。ビルドは公開用のキーだけを受け付ける。管理者画面と開発者用の接続処理はローカルで起動する。プレビュー用ブランチの自動デプロイは初期段階では無効にする。

## 4. Supabaseの接続

開発プロジェクトを利用する場合は既存の公開投稿も表示される。公開前に接続先を確認する。別プロジェクトを使う場合は[接続ガイド](setup.md)に従い全マイグレーション、Edge Functions、Pl@ntNetのSecretsを設定する。

Pagesで確定したHTTPSのURLをAuthのSite URLとRedirect URLsに登録する。Edge Functionsの `APP_ORIGIN` は末尾のスラッシュを除くオリジンに設定する。以前の一時URLは許可一覧から外す。

標準メール送信は組織メンバー宛に制限される。一般ユーザーや審査員が新規登録する場合はカスタムSMTPを設定してから、新しいメールアドレスで確認リンクの到達とログインを試す。

## 5. 審査員向けリンク

通常版のURLに `?demo=1` を付ける。ログイン画面を表示せず、例示用の地図と端末内の図鑑を開く。写真、投稿、位置、いいね、お気に入り、フィードバックは審査用のIndexedDBに保存する。通常版のアカウントとセッションは共有しない。Camera → Use a sample plant photo → Identify plant では例示結果を使う。実写真の識別を選んだ時だけ画像を送信する。

実写真の識別を有効化する前に、`202612220005_judge_access.sql` を適用し、更新版のidentify、publish、delete-observationをデプロイする。続いてSupabase Authの匿名サインインを有効化する。匿名セッションは公開投稿を作成できず、識別候補のみを取得する。識別は匿名ユーザーごとに1日5回、全ゲストの合計で1日50回まで。匿名ユーザーの定期削除と、不正利用を抑えるCAPTCHAの導入を公開前に確認する。[Supabase匿名認証](https://supabase.com/docs/guides/auth/auth-anonymous)

公開前はこのPCで `outputs/Start-Judge-Preview.cmd` を起動する。PC内のプレビューは匿名認証に代えて開発者アカウントの識別処理を使う。終了はCtrl+C。

## 6. 公開後の確認

PCとスマホで地図と図鑑を開く。メール認証後に写真選択、カメラ、位置情報、AI識別、投稿、フィードバック、削除を確認する。認証なしでの投稿を拒否すること、公開URLから管理者機能を呼び出せないことも確認する。

参考資料

- [Cloudflare PagesのGit連携](https://developers.cloudflare.com/pages/get-started/git-integration/)
- [ビルド設定](https://developers.cloudflare.com/pages/configuration/build-configuration/)
- [レスポンスヘッダー](https://developers.cloudflare.com/pages/configuration/headers/)
- [Supabase APIキー](https://supabase.com/docs/guides/api/api-keys)
- [Supabaseメール配信](https://supabase.com/docs/guides/auth/auth-smtp)
