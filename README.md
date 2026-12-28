# Plant observations · CrackleHacks 2026

An observation platform that helps people photograph plants, identify possible species, and explore records on a map. The working title is descriptive until the project owner chooses an official name.

## Current status / 現在の状況

**Connected development MVP is working.** Live Pl@ntNet identification, authenticated publication, shared database reads, species information retrieval, and deletion were verified through both automated integration tests and Chrome. A self-contained offline demo also remains available.

接続済み開発版では、本物の画像のAI識別、ログイン、共有データベースへの投稿、図鑑、地図、プロフィール、いいね、お気に入り、修正申請、削除を利用できます。オフラインデモのサンプル位置・画像・日時は架空で、明示的なデモ表示をしています。

### Run the connected app / オンライン接続済み開発版

1. このPCでは配布フォルダの `Start-live-app.cmd` を起動する。別の環境では[接続ガイド](docs/setup.md)に従い公開設定を用意し、`node scripts/serve.mjs` を実行。
2. Chromeで [http://localhost:4173](http://localhost:4173/) を開く。
3. 上部の **Sign in** からアプリ専用アカウントを作成する。開発時はSupabase組織の登録メールアドレスを使用する（標準メール送信サービスの制限）。
4. 確認メールのリンクから認証し、**Camera** → **Choose file** → **Identify plant** で実写真を識別する。

SupabaseとPl@ntNetのサービスアカウントと、アプリの投稿者アカウントは個別の認証です。

### Run the demo / デモ起動

審査員向けのログイン不要版は通常版のURLに `?demo=1` を付けて開きます。PC用の確認手順と実写真の識別に必要な設定は[公開ガイド](docs/deployment.md)を参照してください。

1. 配布された `Plant-observations-demo.html` をEdgeやChromeで開く。
2. 下部の **Camera** → **Use a sample plant photo** → **Identify plant**。
3. 候補を選び、**Choose on map** で概略地点を指定する。
4. 公開内容の確認にチェックし **Save observation** を押す。
5. 地図とField guideで記録を確認する。

この単一HTMLは外部サービスなしで起動します。サンプルの識別結果はライブAIの結果ではありません。ブラウザのIndexedDBにローカル保存するため、同じファイル・同じブラウザで再度開くと記録が残ります。

### Development / 開発

Node.js 22以降で次を実行します（外部依存のインストール不要）。現在の設定では開発用Supabaseへ接続します。

```powershell
node scripts/serve.mjs
```

ブラウザで [http://localhost:4173](http://localhost:4173/) を開いてください。起動用の `Start-local.ps1` も同じ処理を行います。

開発環境の制約でlocalhostへ到達できない場合は、同じソースから生成するオフライン版を使えます。

```powershell
node scripts/build-offline.mjs demo.html
```

### Test

```powershell
node --test tests/core.test.js
```

PostgreSQLのマイグレーション・権限・集約などはPGliteを用いた再現テストも追加済みです。Nodeとnpmがある環境で `npm install`、`npm run test:db` を実行します。既に展開済みのPGliteがあれば `PGLITE_MODULE` 環境変数でモジュールの絶対パスを指定できます。

### Live services / 実際のAIとオンライン投稿

[接続ガイド](docs/setup.md) を参照してください。Supabase URLと公開用キーはローカル設定または環境変数から読み込みます。Pl@ntNetの秘密キーはSupabase Edge Function Secretsで管理します。

### Deployment / 公開準備

GitHubのソースからCloudflare Pagesで通常版をビルドする構成です。ビルドコマンドは `node scripts/build-pages.mjs`、出力先は `dist` です。公開設定と確認の手順は[公開ガイド](docs/deployment.md)にあります。

## Technology stack

- HTML, CSS, JavaScript ES modules
- Leaflet 1.9.4, OpenStreetMap tiles and bundled Natural Earth base map
- Supabase JS 2.121.0, PostgreSQL, Supabase Auth, Storage, Edge Functions
- Pl@ntNet API for identification; Wikimedia for first-time species information
- IndexedDB for the clearly labeled local demo
- Node.js for the local server and unit tests

## How it works / システム構成

```mermaid
flowchart LR
  U[Browser] -->|area / filters| DB[(PostgreSQL)]
  U -->|login| AUTH[Supabase Auth]
  U -->|photo + JWT| F[Edge Functions]
  F --> P[Pl@ntNet]
  F -->|new species only| W[Wikipedia]
  F --> DB
  F --> S[Storage]
  U -->|public photo| S
  U --> M[Leaflet map]
```

デモ時は同じUIをIndexedDBにつなぎ、外部サービスを必要としない構成です。ソースは機能ごとに分かれています。

| ファイル | 役割 |
| --- | --- |
| `frontend/index.html`, `styles/app.css` | 共通UI、レスポンシブデザイン |
| `frontend/js/app.js` | 画面遷移、フォーム、状態管理 |
| `frontend/js/views.js`, `icons.js` | 写真カード・画面表示・アイコン |
| `frontend/js/map.js`, `cluster.js` | 地図、範囲、ズーム別の種単位集約 |
| `frontend/js/media.js` | カメラ、画像縮小・再エンコード、位置取得 |
| `frontend/js/model.js` | 位置の概略化、期間、経験値計算 |
| `frontend/js/demo-store.js` | ローカルの保存・検索・SNS処理 |
| `frontend/js/remote-store.js` | Supabaseへの通信 |
| `supabase/migrations/` | テーブル、RLS、SQL関数、種情報の再利用 |
| `supabase/functions/` | 植物識別、投稿、削除のサーバー処理 |
| `scripts/` | ローカルHTTPサーバー、単一HTML生成 |
| `tests/` | 中核処理・SQLの振る舞いのテスト |

## Documentation

- [Architecture and implementation details / 技術設計](docs/architecture.md)
- [Database and API / DB・通信仕様](docs/database-api.md)
- [Setup / 外部サービス接続手順](docs/setup.md)
- [Test results / テスト結果](docs/testing.md)
- [Credits / 出典](docs/credits.md)
- [AI usage / AI利用記録](docs/ai-usage.md)
- [Submission draft / 応募文・デモ動画案](docs/submission.md)

The observations are reports of what people recorded. They can help people explore plants and identify areas for further study. They cannot establish population density or ecological change without an appropriate sampling and validation process.
