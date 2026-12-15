# デプロイ

トランクベース開発で、`main`だけを長く生きるブランチとして使う。作業ブランチは短く保ち、PRでCIが通ったら`main`へマージする。

| 環境       | Worker          | D1                 | デプロイのきっかけ       | ワークフロー                              |
| ---------- | --------------- | ------------------ | ------------------------ | ----------------------------------------- |
| staging    | `swap-item-stg` | `swap-item-stg-db` | `main`へのpush（マージ） | `.github/workflows/deploy-staging.yml`    |
| production | `swap-item`     | `swap-item-db`     | `v*`タグのpush           | `.github/workflows/deploy-production.yml` |

どちらも、CIと同じ検証 → リモートD1へのマイグレーション → デプロイ → `/health`のスモークテストの順に進む。共通の手順は`.github/workflows/deploy.yml`にある。環境の切り替えは`cloudflare.config.ts`の`mode`で行う。

- staging: <https://swap-item-stg.peaceee-programming.workers.dev/health>
- production: <https://swap-item.peaceee-programming.workers.dev/health>

## stagingの検証用データ

交換提案を試すためのダミーの交換相手の品は、Actions の「Seed staging」（`.github/workflows/seed-staging.yml`）を Run workflow で手動実行して投入する。内容は`scripts/partners.ts`にあり、再実行するとダミーの品を元に戻し、それらを含む未回答の提案を無効にする。デプロイのたびには実行しない。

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

初回デプロイ前に、staging は `swap-item-stg-photos`、production は `swap-item-photos` を非公開バケットとして用意する。Worker の `PHOTOS` バインディングが指すバケット名は `environments.ts` にある。公開アクセスは有効にしない。ローカル開発ではエミュレーターを使用する。動画登録にはD1の `0008_item_video` を適用する。動画の保存と読み出しにはR2の利用料が発生し得る。
