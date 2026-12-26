# デプロイ

トランクベース開発で、`main`だけを長く生きるブランチとして使う。作業ブランチは短く保ち、PRでCIが通ったら`main`へマージする。

| 環境       | Worker          | D1                 | デプロイのきっかけ       | ワークフロー                              |
| ---------- | --------------- | ------------------ | ------------------------ | ----------------------------------------- |
| staging    | `swap-item-stg` | `swap-item-stg-db` | `main`へのpush（マージ） | `.github/workflows/deploy-staging.yml`    |
| production | `swap-item`     | `swap-item-db`     | `v*`タグのpush           | `.github/workflows/deploy-production.yml` |

どちらも、CIと同じ検証 → リモートD1へのマイグレーション → デプロイ → `/health`のスモークテストの順に進む。stagingでは、マージ後と同じ内容（Gitのtree）をPRのCIがStoriesも含めて検証済みなら、検証を省く。productionでは必ず検証する。共通の手順は`.github/workflows/deploy.yml`にある。環境の切り替えは`cloudflare.config.ts`の`mode`で行う。

- staging: <https://swap-item-stg.peaceee-programming.workers.dev/health>
- production: <https://swap-item.peaceee-programming.workers.dev/health>

## stagingの検証用データ

交換提案を試すためのダミーの交換相手の品は、Actions の「Seed staging」（`.github/workflows/seed-staging.yml`）を Run workflow で手動実行して投入する。内容は`scripts/seed.ts`、再実行時の影響は [p0.md](p0.md#ローカルでの動作確認) にある。デプロイのたびには実行しない。

## ダッシュボードでの設定変更

Workerの設定は`cloudflare.config.ts`を正とし、デプロイのたびにその内容で上書きする。ダッシュボードで変えたログ設定や通常の変数は、次のデプロイで元に戻る。例外は種類「Secret」の変数で、デプロイしても残る。

**鍵やパスワードは、必ず種類「Secret」で登録する。** 通常の変数として登録すると、デプロイ時に設定の差分として値がGitHub Actionsのログに表示される。このリポジトリは公開なので、ログは誰でも読める。表示された時は、ログを消すだけでなく値を作り直す。

## 本番へのリリース

stagingで動作を確認したら、`main`のコミットにタグを打つ。

```bash
git switch main && git pull
gh release create v0.1.0 --target main --generate-notes
```

`main`に含まれないコミットへのタグはデプロイされない。

## マイグレーションの注意

マイグレーションは新しいコードのデプロイより前に適用される。適用からデプロイまでの間は古いコードが新しいスキーマで動くため、マイグレーションは古いコードと互換にする（expand → contract）。

- カラムやテーブルの追加は先に入れてよい。
- 削除やリネームは、コードが使わなくなったことを本番にリリースしたあと、別のPRで行う。
- 1つのタグに複数のマイグレーションが入ることがあるが、同じ順番で先にstagingへ適用されている。

## ロールバック

- コード: Cloudflareダッシュボードの Workers → Deployments から前のバージョンへ戻す。各バージョンにはリリースのタグ名が付いている。急がないときは、修正を`main`に入れて新しいタグを打つ。
- D1: D1 Time Travelで時点を指定して復元する。

## 初期設定（リポジトリ管理者）

1. Cloudflareで API トークンを作る。権限はアカウントの Workers Scripts:Edit と D1:Edit。
2. GitHub の Settings → Environments に`staging`と`production`を作り、それぞれ（またはリポジトリのSecretsに）`CLOUDFLARE_API_TOKEN`と`CLOUDFLARE_ACCOUNT_ID`を登録する。
3. `production` Environment の Deployment branches and tags で、`v*`タグだけを許可する。
4. Rulesets で`main`を保護し（PR必須、`Check, test, and build`を必須チェック）、`v*`タグの作成と削除を管理者に限定する。

## 商品動画・写真用のR2

初回デプロイ前に、staging は `swap-item-stg-photos`、production は `swap-item-photos` を非公開バケットとして用意する。Worker の `PHOTOS` バインディングは環境ごとの Worker 名から決まる。公開アクセスは有効にしない。ローカル開発ではエミュレーターを使用する。動画の保存と読み出しにはR2の利用料が発生し得る。

## AIの接続先

AIに設定するMCPサーバーのURLは、環境ごとに `https://<ホスト>/mcp` で固定。追加の設定は要らない。

ChatGPTやMuseから接続できない時は、Workers Logsの `Rejected OAuth client registration` を確認する。Workers Logsは `cloudflare.config.ts` で有効にしている（URLに含まれる秘密を残さないため、リクエストごとの記録はしない）。AI側の戻り先が変わっていれば、記録されたアドレスを確かめて `src/edge/apps.ts` に足す。

## Googleログインの設定

WebのログインとAIの接続にはGoogleのOAuthクライアントを使う。`cloudflare.config.ts` で必須のSecretとして宣言しているため、**値を登録していない環境へのデプロイは失敗する**（誰もログインできない状態で公開しないため）。最初のデプロイより前に登録する。

1. [Google Cloud コンソール](https://console.cloud.google.com/auth/clients)でプロジェクトを作り、「ブランディング」にアプリ名とサポート用メールアドレスを登録する。スコープは`openid`と`email`だけで、Googleの審査は要らない。「対象」は「外部」にし、公開ステータスを「本番環境」にする（「テスト」のままでは、登録したテストユーザーしかログインできない）。
2. 種類が「ウェブ アプリケーション」のクライアントをstagingと本番で別々に作り、承認済みのリダイレクトURIを1つずつ登録する。
   - staging: `https://swap-item-stg.peaceee-programming.workers.dev/login/callback`
   - production: `https://swap-item.peaceee-programming.workers.dev/login/callback`
   - ローカルで試す場合: `http://localhost:5173/login/callback`（stagingのクライアントに追加してよい）
3. Cloudflareダッシュボードの Workers → 対象のWorker → Settings → Variables and Secrets で、`GOOGLE_CLIENT_ID`と`GOOGLE_CLIENT_SECRET`を種類「Secret」で登録する。デプロイし直しても値は残る。
4. ローカルでは`.dev.vars`（gitの対象外）に`GOOGLE_CLIENT_ID=…`と`GOOGLE_CLIENT_SECRET=…`を書く。
