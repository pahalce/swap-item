# worktreeを使った並列開発

ローカルD1はworktreeごとに別のDBになる。worktreeを作成したら `vp run worktree:setup` を実行する。

ブランチを取り込んでマイグレーションが増えたら、各worktreeで `vp run db:migrate:local` を実行する。ローカルD1を作り直す時は、`.cloudflare/state/` を削除してから同じコマンドを実行する。

リモートのD1はすべてのworktreeで共有される。リモートへのマイグレーションとデプロイは手元から行わず、CDに任せる（[デプロイ](deployment.md)）。
