# 外部サービス接続手順

2026年12月23日、SupabaseとPl@ntNetの開発用接続は設定・実地検証済みです。

| 設定 | 実施状況 |
| --- | --- |
| Supabase開発用プロジェクト | `plant-observations-dev` |
| PostgreSQL | CLIの `db push` で全マイグレーションを適用 |
| Edge Functions | `identify`、`publish`、`delete-observation`、`judge-identify` |
| Pl@ntNet | 無料プランのAPIキーをSupabaseのSecretsに登録済み |
| APP_ORIGIN | `https://plant-observations.pages.dev` |
| Auth Site URL | `https://plant-observations.pages.dev` |
| フロントの公開用キー | このPCの `scripts/config.local.json` に設定済み |

開発アプリは [http://localhost:4173](http://localhost:4173/) で起動できます。アプリ内でアカウント作成する場合、Supabase組織に登録したメールアドレスを使うと標準メール送信サービスによる確認が可能です。一般のユーザーにメール確認を提供するには公開前にカスタムSMTP等を設定する必要があります。[Supabaseメール送信ガイド](https://supabase.com/docs/guides/auth/auth-smtp)

以下の手順は、別の開発環境や本番用プロジェクトを作成する際の再現用です。

## 1. アカウント準備（無料枠）

- [Supabase](https://supabase.com/dashboard/sign-up) でアカウントを作成し、無料の新規プロジェクトを用意する。
- [Pl@ntNet API](https://my.plantnet.org/) の無料アカウントを作成し、識別APIキーを取得する。現行案内では500回/日まで無料。
- 秘密キー（Pl@ntNetのAPIキー、Supabase secret/service_role、DBパスワード）をチャットやGitHubに貼らない。

SupabaseのProject URLおよびpublishable keyはブラウザ向けの設定に使用できる公開情報。SupabaseプロジェクトのAPI設定やConnect画面を確認する。
[Supabase APIキー移行ガイド](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)

## 2. 本番用DBとEdge Functions（公開前の準備）

このソースに `supabase/config.toml` とマイグレーションが含まれている。CLIで接続する場合、[公式CLI導入ガイド](https://supabase.com/docs/guides/local-development/cli/getting-started) に従いインストールする。Node.jsがある場合はnpmでプロジェクト依存として追加、またはWindowsのScoopから導入できる。

新しい専用プロジェクトへ接続する場合のコマンド例。

```powershell
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase functions deploy identify
supabase functions deploy publish
supabase functions deploy delete-observation
supabase functions deploy judge-identify --no-verify-jwt
```

CLI 3.8.0以降なら、開発用プロジェクトを明示して管理API経由で接続できる。Dockerが使えない場合は以下の手順で全マイグレーションを適用する。

```powershell
supabase db push --remote=YOUR_PROJECT_REF
supabase functions deploy identify publish delete-observation --remote=YOUR_PROJECT_REF --use-api
supabase functions deploy judge-identify --remote=YOUR_PROJECT_REF --use-api --no-verify-jwt
```

審査用識別は `APP_ORIGIN` に指定した本番サイト専用。SupabaseのSecretsに `JUDGE_RATE_SECRET` として32バイト以上のランダム値を登録する。匿名サインインは無効にする。

実環境の変更を伴うので、接続先を確認してから実行する。npm版CLIの場合はコマンドの前に `npx` を付ける。DBマイグレーションには写真用バケット、RLS、公開ビュー・RPCも入っている。

Edge FunctionsのSecrets画面に `PLANTNET_API_KEY` と取得した値を登録する。URL・SupabaseのサーバーキーはEdge環境の標準変数を使う。`APP_ORIGIN` は最終フロントエンドの正しいHTTPSオリジンを設定する。開発段階はlocalhostも認める。公開前はアクセス元を確認する。
[Edge Functionsデプロイ](https://supabase.com/docs/guides/functions/deploy) · [Secretsの設定](https://supabase.com/docs/guides/functions/secrets)

## 3. フロントエンド設定

通常版のローカル起動には環境変数 `SUPABASE_URL` と `SUPABASE_PUBLISHABLE_KEY` を使う。またはGit管理対象外の `scripts/config.local.json` に公開設定を記入する。

```json
{
  "supabaseUrl": "https://YOUR_PROJECT_REF.supabase.co",
  "supabasePublishableKey": "YOUR_PUBLISHABLE_KEY"
}
```

公開は[公開ガイド](deployment.md)を参照する。設定がない場合、ローカル版はデモで起動する。Pages向けビルドは設定がなければ停止する。

## 4. 実際の操作チェック

1. 実写真の識別候補を取得し、投稿。
2. 同じ種の別投稿でspecies行が増えないことを確認。
3. 二人目のユーザーで別人の投稿を編集・削除できないことを確認。
4. 連打でいいねが重複しないことを確認。
5. スマホからカメラと位置取得の許可・拒否を実地テスト。
6. PC/スマホで地図範囲・ズーム・期間・種の選択を確認。
7. 公開デモのURLとログイン手順を記録し、審査用動画とスクリーンショットを作る。

## ローカルで実際のAIだけ試す方法

秘密キーをローカルの .env ファイルに記録した場合、Node.js 24では `node --env-file=.env scripts/serve.mjs` を実行できる。空の `.env.example` が雛形。ブラウザのローカルデモ上で自分の画像を選び識別すると、ローカルHTTPサーバーがPl@ntNetを呼び出す。デモのローカル保存は共有DBに送信されない。

## スマホでの一時確認

プロジェクト直下で `node scripts/serve.mjs --preview` を実行し、別の端末で `cloudflared tunnel --url http://127.0.0.1:4174` を起動する。表示されたHTTPSのURLをSupabase AuthのRedirect URLsに追加し、Edge Functionsのシークレット `APP_ORIGIN` に末尾のスラッシュを除いたURLを設定する。再起動でURLが変わったら両方を更新する。

スマホでURLを開き、Sign inからアプリ用のアカウントでログインする。初回はCreate accountで登録する。Supabase標準のメール送信を使う場合は組織メンバーのメールアドレスを使う。Cameraを開き、撮影と位置情報の許可を確認する。

公開中はURLを知っている人がアクセスできる。確認後はトンネルとプレビューサーバーを停止する。今回のWindows環境ではoutputs内のStop-mobile-preview.cmdで両方を停止できる。

## 開発者版の起動

このPCでは outputs/Start-Developer.cmd をダブルクリックし、1でPC、2でスマホを選ぶ。スマホではPCに表示されたQRを読み取り、ブラウザの「ホーム画面に追加」を使う。QRが自動で開かない場合、PCの http://127.0.0.1:4176/ を開く。QRは10分以内に1回だけ使用できる。接続中はPCを起動したままにする。終了は起動した端末で Ctrl+C。再起動時にURLが変わるため、スマホは新しいQRで開く。

開発者版は通常の投稿者と同じ権限で共有DBを使用する。投稿は公開され、専用アカウントの投稿のみ削除できる。PCで認証を代行するため、ログイン画面は表示されない。別のPCではNode.js 24、PowerShell 7、Supabase CLI、cloudflared、qrcode-generator 1.4.4が必要。現在の環境では work/supabase-cli、work/mobile-preview、work/mobile-preview/package を参照する。初回の専用アカウント作成には管理者としてCLIにログインし、pwsh -File scripts/setup-developer.ps1 を実行する。既存のPCでは設定済み。

認証情報はWindowsのDPAPIで暗号化し work/developer-account.dpapi に保存する。配布ZIPには含めない。通常版の公開キーは公開設定として扱う。開発者版は scripts/serve.mjs がキーを含まない設定を返す。scripts/developer-account.mjs で認証し、scripts/developer-bridge.mjs が操作を制限する。スマホは frontend/js/developer-store.js を通じて操作する。Pl@ntNetの秘密鍵はSupabase Edge Functions内で使用する。
