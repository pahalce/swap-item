# レビューチェックリスト

コードレビューで繰り返し確認する観点を、変更する場所ごとに分けたもの。設計の背景は [architecture.md](../architecture.md) にある。

## 使い方

PRを開くか更新すると、GitHub Actionsが指摘をPRにコメントする。手元では、Claude Codeで `/checklist-review` を実行する。手順の本体は [checklist-review スキル](../../.agents/skills/checklist-review/SKILL.md) にある。

## 自動レビューの準備

GitHub Actionsのレビューは、リポジトリのシークレットに `CLAUDE_CODE_OAUTH_TOKEN`（`claude setup-token` で発行）か `ANTHROPIC_API_KEY` のどちらかがある時だけ動く。Claude GitHub Appがリポジトリに入っている必要がある。

## lintに移した項目

機械的に判定できる項目はlintに移し、レビューでは確認しない。D4、D5、A5は欠番。

lintの例外はコメントで書けない。`vite.config.ts` の `overrides` に、例外だけを置いた小さなファイルを指定する。例外を足した変更では、範囲がそのファイルに収まっているかを確認する。

## 項目の書式

各項目は次の4点で構成する。

- **確認**: 満たすべきこと。
- **兆候**: 違反が疑われるコードの形。検索の手がかりにする。
- **直し方**: このリポジトリでの定石と参考になる実装。
- **対象外**: 指摘しない場合。

## 項目を増やす時

同じ種類の指摘が2回出たら項目にする。項目IDは変更しない。不要になった項目は削除し、IDを再利用しない。lintや型で機械的に防げるようになった項目は、チェックリストから外して設定に移す。
