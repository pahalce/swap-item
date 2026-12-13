# worktreeを使った並列開発

ローカルD1は`.cloudflare/state/`に保存されるため、worktreeごとに別のDBになる。開発サーバーのポートは空いているものが自動で選ばれる。DockerやTestcontainersは不要。

worktreeを作成したら、そのディレクトリで次を実行する。

```bash
vp run worktree:setup
vp run dev
```

ブランチを取り込んでマイグレーションが増えたら、各worktreeで`vp run db:migrate:local`を実行する。ローカルD1を作り直すときは`.cloudflare/state/`を削除してから同じコマンドを実行する。

リモートのD1（stagingとproduction）はすべてのworktreeで共有される。リモートへのマイグレーションとデプロイは手元からは行わず、CDに任せる（[デプロイ](deployment.md)）。
