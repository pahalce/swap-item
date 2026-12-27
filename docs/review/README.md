# レビューチェックリスト

コードレビューで繰り返し確認する観点を、変更する場所ごとに分けたもの。設計の背景は [architecture.md](../architecture.md) にある。

## 使い方

手元では、Claude Codeで `/checklist-review` を実行する。手順の本体は [checklist-review スキル](../../.agents/skills/checklist-review/SKILL.md) にある。

読み上げ、読み込みの速さ、安全性、ブラウザ対応は [web-guidance-review スキル](../../.agents/skills/web-guidance-review/SKILL.md) で見る。Claude Codeでは、画面やヘッダーを10行以上変えて作業を終えようとすると、終了を一度止めてレビューを頼む。それより小さい変更とほかの環境では、`/web-guidance-review` を手で実行する。PRの自動レビューには含まれない。

- AIの判断では実行し忘れるため、作業の終了時にも必ず頼む。
- 10行は、文言や値だけの直しで毎回止まらないための目安。小さな変更は、10行に達するまで数え続ける。
- `src/app.ts` は、ヘッダーに関係のない変更が多いので、自動では頼まない。ヘッダーを変えた時は手で実行する。

## 自動レビューの準備

GitHub Actionsのレビューは、リポジトリのシークレットに `CLAUDE_CODE_OAUTH_TOKEN`（`claude setup-token` で発行）か `ANTHROPIC_API_KEY` のどちらかがある時だけ動く。Claude GitHub Appがリポジトリに入っている必要がある。

## lintに移した項目

機械的に判定できる項目はlintに移し、レビューでは確認しない。D4、D5、A5は欠番。

lintの例外はコメントで書けない。`vite.config.ts` の `overrides` に、例外だけを置いた小さなファイルを指定する。例外を足した変更では、範囲がそのファイルに収まっているかを確認する。

## 項目を増やす時

同じ種類の指摘が2回出たら項目にする。項目IDは変更しない。不要になった項目は削除し、IDを再利用しない。lintや型で機械的に防げるようになった項目は、チェックリストから外して設定に移す。
