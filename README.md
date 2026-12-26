# swap-item

MuseやChatGPTに手持ちのモノとほしいモノを伝えると、AIエージェントが品を探して知らせ、お互いに「ほしい」と思った2人が、本当に交換するかを決められる物々交換サービスを目指しています。Web UIは補助的な利用窓口です。

[ユーザーストーリーと優先度](docs/user-stories.md)

[公開環境のヘルスチェック](https://swap-item.peaceee-programming.workers.dev/health)

AIからは、全員共通の `<ホスト>/mcp` をMCPサーバーとして登録し、Googleアカウントでログインして許可すると使えます。ChatGPTとMuseに対応しています。

出品には、一時URLから動画全体を取得して解析できるAI環境が必要です。サービス側では推論も静止画の抽出も行いません。定期報告の予約・実行・通知も、利用者のMuseやChatGPTが行います。

## 開発

意図はコードで表します。コードコメントは禁止で、`vp check` と `vp test` が検査します。コメントがないと意図が伝わらない場合は、設計を直します。ドキュメントには、コードから読み取れないことだけを書きます。

名前が `:cached` で終わるコマンドは、前回の成功から内容が変わっていなければ実行せず、その結果を再利用します。コミット時のフックも同じ結果を使うため、コミット前の確認には `vp run test:cached` を使うと待ち時間が減ります。

- [試し方とAIの接続](docs/p0.md)
- [設計判断とその理由](docs/architecture.md)
- [worktreeを使った並列開発](docs/worktree-development.md)
- [データベーステスト](docs/database-testing.md)
- [mutation test](docs/mutation-testing.md)
- [スワイプとマッチの画面の設計](docs/swipe.md)
- [デプロイ](docs/deployment.md)
- [レビューチェックリスト](docs/review/README.md)
