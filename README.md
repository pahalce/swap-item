# swap-item

MuseやChatGPTに手持ちのモノと交換条件を伝えると、AIエージェントが交換相手を探し、本人が提案を承認できる物々交換サービスを目指しています。Web UIは補助的な利用窓口です。

[ユーザーストーリーと優先度](docs/user-stories.md)

[公開環境のヘルスチェック](https://swap-item.peaceee-programming.workers.dev/health)

## 開発

ローカル開発・CI・デプロイで使う Node.js のバージョンは [.node-version](.node-version) に固定しています。Vite+ では `vp env current` で使用中のバージョンを確認できます。

- [P0の使い方・招待URLによるオンボーディングとAI接続](docs/p0.md)
- [アーキテクチャと依存方向](docs/architecture.md)
- [worktreeを使った並列開発](docs/worktree-development.md)
- [データベーステスト](docs/database-testing.md)
- [デプロイ](docs/deployment.md)
