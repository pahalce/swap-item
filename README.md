# swap-item

MuseやChatGPTに手持ちのモノと交換条件を伝えると、AIエージェントが交換相手を探し、本人が提案を承認できる物々交換サービスを目指しています。Web UIは補助的な利用窓口です。

[ユーザーストーリーと優先度](docs/user-stories.md)

[公開環境のヘルスチェック](https://swap-item.peaceee-programming.workers.dev/health)

## Webで商品を見る

`/guide` から「みんなの商品」または「自分の商品」を開き、発行済みのChatGPT用接続URLかMuse用の鍵でログインします。セッションは30分で失効します。共有端末では閲覧後にログアウトしてください。

- `/items` は自分を含む全利用者の検索公開中・未交換の商品を12件ずつ表示します。説明やタグで絞り込めます。
- `/items/mine` は非公開・条件未設定・交換済みを含む自分の全商品と交換条件を表示します。

「自分の商品」では、写真（JPEG・PNG・WebP）とタグを選んで商品を登録できます。1 MBを超える写真はブラウザでJPEGに縮小し、写真本体を非公開のR2に、参照パスをD1に保存します。交換条件はAIで設定してください。AI経由の新規登録には従来どおりHTTPS画像URL（`photo`）が必要です。ローカルの `vp run seed:local` は同梱のサンプル写真を5商品に設定します。

## 開発

ローカル開発・CI・デプロイで使う Node.js のバージョンは [.node-version](.node-version) に固定しています。Vite+ では `vp env current` で使用中のバージョンを確認できます。

- [P0の使い方・オンボーディングとAI接続](docs/p0.md)
- [アーキテクチャと依存方向](docs/architecture.md)
- [worktreeを使った並列開発](docs/worktree-development.md)
- [データベーステスト](docs/database-testing.md)
- [デプロイ](docs/deployment.md)
