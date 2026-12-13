# worktreeを使った並列開発

ローカルD1は`.cloudflare/state/`に保存されるため、worktreeごとに別のDBになる。開発サーバーのポートは空いているものが自動で選ばれる。DockerやTestcontainersは不要。

worktreeを作成したら、そのディレクトリで次を実行する。

```bash
vp run worktree:setup
vp run dev
```

ブランチを取り込んでマイグレーションが増えたら、各worktreeで`vp run db:migrate:local`を実行する。ローカルD1を作り直すときは`.cloudflare/state/`を削除してから同じコマンドを実行する。

本番のD1はすべてのworktreeで共有される。リモートへのマイグレーションとデプロイは、mainへマージしたあとに1か所から実行する。
