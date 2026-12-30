# データベースと通信設計

```mermaid
erDiagram
  PROFILES ||--o{ OBSERVATIONS : creates
  SPECIES o|--o{ OBSERVATIONS : classifies
  PROFILES ||--o{ LIKES : likes
  OBSERVATIONS ||--o{ LIKES : receives
  PROFILES ||--o{ FAVORITES : saves
  OBSERVATIONS ||--o{ FAVORITES : saved
  PROFILES ||--o{ CORRECTION_REQUESTS : proposes
  OBSERVATIONS ||--o{ CORRECTION_REQUESTS : concerns
  PROFILES ||--o{ IDENTIFICATION_SESSIONS : requests
```

| テーブル | 主な内容 |
| --- | --- |
| profiles | Authユーザーの表示名 |
| species | 学名の正規化名・分類ID・説明・情報取得状態・外部出典 |
| observations | 投稿者、種ID（未同定ならNULL）、写真パス、概略座標、観察日、投稿日、状態、識別スコア、いいね件数 |
| likes / favorites | 観察IDとユーザーID。複合主キーにより同一ユーザーの重複を防止 |
| correction_requests | 投稿に対する修正案と根拠、申請状態 |
| feedback | 送信者、分類、件名、本文、送信日時。管理者が閲覧・削除する |
| identification_sessions | 所有者、識別候補、検証済みの画像ハッシュ。クライアントから直接読めない |
| rate_limits | 日ごとの回数制限 |
| pending_photo_deletions | 削除処理が途中で失敗した際に再試行するための画像パス |

### 種の再利用

SQLの `claim_species` で正規化した学名または既知分類IDを照合。一意制約と短時間のテーブルロックで同時登録を防ぐ。最初の種情報取得にはUUIDトークンを割り当て、取得した処理だけが完了状態にできる。取得に失敗した場合は後から再試行可能。

同義語を完全に統一するには、GBIF/Catalogue of Lifeの最新版との照合を追加する必要がある。現状はPl@ntNetが返すGBIF IDがある場合に利用し、手入力した別の学名は未検証の候補として登録される。

### API契約

| 操作 | HTTP / URL | 主な内容 |
| --- | --- | --- |
| 識別 | POST /functions/v1/identify | multipart image（JPEG）、Bearer JWT → candidates、identificationId |
| 審査版の識別 | POST /functions/v1/judge-identify | multipart image（JPEG）、公開用キー → candidates。ログイン不要。接続元ごとに1日20回、審査版全体で50回 |
| 投稿 | POST /functions/v1/publish | multipart image、metadata JSON、JWT → id |
| 削除 | POST /functions/v1/delete-observation | JSON id、JWT → deleted |
| 地図 | POST /rest/v1/rpc/map_observations | bounds、zoom、species、期間 → groups、observations、species、limited |
| 詳細・図鑑 | GET /rest/v1/observation_feed | ID、種、投稿者、ページなど → 公開可能な観察 |
| プロフィール | POST /rest/v1/rpc/profile_stats | profile_id → 観察数、種数、XP、いいね数 |
| いいね・お気に入り | POST / DELETE /rest/v1/likes、favorites | 本人の関係のみ |
| 修正申請 | POST /rest/v1/correction_requests | observation_id、proposal、reason、requested_by、任意の proposed_name |
| フィードバック | POST /rest/v1/feedback | id、sender_id、title、body、category |

審査版では識別のみ上記の専用APIを使用し、観察、いいね、お気に入り、修正提案、フィードバックはブラウザに保存する。種の解説は学名を使って英語版Wikipediaから取得する。

エラーは不正な入力400、未認証401、権限不備等403、対象なし404、データ容量413、回数制限429、その他サーバー障害500、外部サービス障害502、サービス未設定503、タイムアウト504。

## RLS

匿名閲覧は公開プロフィール、植物種、公開観察・写真のみに限定。ユーザーは本人プロフィールの表示名、自分のいいね・お気に入り・申請のみ操作可能。観察と種の書き込み・削除はサーバー処理で行う。Storageは公開した写真の読み取りを許容し、クライアント直接アップロードを許可するポリシーは作成しない。

SQLの開発テストではAuthやStorageの最低限のテーブルとロールをローカルに作成して確認した。2026年12月23日に、専用のホストSupabase開発環境でも、認証、実画像識別、投稿、共有読取、種の再利用、RLS、写真削除を統合テストで確認した。
