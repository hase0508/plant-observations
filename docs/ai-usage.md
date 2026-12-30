# AI利用記録

2026-12-22: 開発者が植物観察を市民科学・図鑑・地図に統合するコンセプト、要件、手書きUIスケッチを提供。Codexの支援により設計案、フロントエンド・バックエンド・DB SQL、テスト、README、応募文の草稿を作成した。

画像生成（内蔵imagegen）で1枚のサンプル画像アトラスを生成し、2×2のパネルを4枚のJPEGに抽出した。保存先は `frontend/assets/plants/plant-atlas.png`、`cherry.jpg`、`maple.jpg`、`dandelion.jpg`、`fern.jpg`。

生成プロンプト

> Create a single square four-panel botanical photo contact sheet for a citizen science plant observation demo app. Four equal square photos in a precise 2×2 grid, no border, no captions: pink Japanese cherry blossoms, red Japanese maple leaves, yellow dandelion, and green autumn fern. Realistic handheld field photographs, natural light, centered subjects, no people, no watermark. Used only as explicitly labeled illustrative sample data.

写真は現地の記録と明確に区別する。サンプル識別結果をPl@ntNetの実際の応答として扱わない。識別サービスのAI利用と開発支援AI利用の両方をクレジットする。

2026-12-23: 開発者がSupabaseとPl@ntNetの登録・ログイン、CLI認証を実施。Codexの支援で開発DBとEdge Functionsへの接続、秘密キーの設定、実写真を使用した統合テスト、Chromeの実画面テスト、低信頼度の候補表示改善、テスト記録の更新を行った。

2026-12-28: Codexの支援で管理者画面、フィードバック、審査用デモ、Cloudflare Pagesの公開、権限の点検、匿名アカウントを作成しない写真識別、定期削除、英語READMEを整備した。

2026-12-30: Codexの支援で審査用デモの識別上限調整、Wikipediaの解説とリンクの取得、英語の動画台本と応募文の翻訳・事実確認を行った。
