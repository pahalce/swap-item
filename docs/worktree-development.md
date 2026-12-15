# worktreeを使った並列開発

ローカルのD1とR2は`.cloudflare/state/`に保存されるため、worktreeごとに別のデータになる。開発サーバーのポートは空いているものが自動で選ばれる。DockerやTestcontainersは不要。

worktreeを作成したら、そのディレクトリで次を実行する。

```bash
vp run worktree:setup
vp run dev
```

`worktree:setup`は依存をインストールし、`vp run local`で[動作確認できる状態](p0.md#ローカルでの動作確認)を用意する。ブランチを取り込んでマイグレーションが増えたら、各worktreeで`vp run local`を実行する。ローカルのデータを作り直すときは`.cloudflare/state/`を削除してから同じコマンドを実行する。

リモートのD1（stagingとproduction）はすべてのworktreeで共有される。リモートへのマイグレーションとデプロイは手元からは行わず、CDに任せる（[デプロイ](deployment.md)）。
