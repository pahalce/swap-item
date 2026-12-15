# レビューチェックリスト

コードレビューで繰り返し確認する観点を、変更する場所ごとに分けたもの。設計の背景は [architecture.md](../architecture.md) にある。

## 使い方

PRを開くか更新すると、GitHub Actions（`.github/workflows/review.yml`）がこの手順でレビューし、指摘をPRにコメントする。手元では、Claude Codeで `/checklist-review` を実行する。手順の本体は [checklist-review スキル](../../.agents/skills/checklist-review/SKILL.md) にある。

1. 差分に含まれるファイルのパスを下の表と照らし、該当するチェックリストだけを読む。`node scripts/review-checklists.ts [比較元]` が、各ファイル冒頭の `applies_to` から同じ対応を出力する。
2. チェック項目ごとに、差分が追加・変更した行を確認する。差分が触れていない既存コードは対象にしない。
3. 指摘は「項目ID、`ファイル:行`、何が問題か、どう直すか」を1件ずつ書く。項目の「対象外」に当たる場合は指摘しない。
4. 該当するチェックリストがない変更（文書だけ、設定だけなど）は、このチェックリストでは確認しない。

| 変更したパス                                                                   | 読むチェックリスト                                           |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `src/modules/*/domain.ts`                                                      | [domain.md](domain.md)                                       |
| `src/modules/*/application.ts`、`src/modules/*/ports.ts`                       | [application.md](application.md)                             |
| `src/adapters/outbound/**`、`migrations/**`                                    | [persistence.md](persistence.md)                             |
| `src/adapters/inbound/**`、`src/composition.ts`、`src/index.ts`、`src/edge/**` | [inbound.md](inbound.md)                                     |
| `web/**`、`index.html`                                                         | [web.md](web.md)                                             |
| `**/*.test.ts`、`**/*.test.tsx`、`tests/**`                                    | [テストの書き方](../../.agents/skills/test-writing/SKILL.md) |

1つの変更が複数の行に当たる場合は、当たったチェックリストをすべて読む。

## 自動レビューの準備

GitHub Actionsのレビューは、リポジトリのシークレットに `CLAUDE_CODE_OAUTH_TOKEN`（`claude setup-token` で発行）か `ANTHROPIC_API_KEY` のどちらかがある時だけ動く。どちらもなければ何もせずに成功する。Claude GitHub Appがリポジトリに入っている必要がある。

- 下書きのPRと、フォークからのPRはレビューしない。
- 対象のチェックリストがない変更では、レビューを実行しない。
- コミットを追加するたびに再レビューする。同じ行への同じ項目の指摘は繰り返さず、まとめのコメントは1件を更新する。
- レビューはコードを変更しない。使える操作は、ファイルの読み取り、`git diff` などの参照、PRへのコメントだけにしている。

## lintで検査する項目

機械的に判定できる項目は、チェックリストではなくlintが検査する（`vp check`、CIとコミット時に実行）。ルールは `lint/review-rules.ts` と `vite.config.ts` にある。レビューではこれらを確認しない。

| 項目                                       | ルール                                              | 対象                                         |
| ------------------------------------------ | --------------------------------------------------- | -------------------------------------------- |
| D3 のうち、`domain.ts` の非同期処理        | `review/no-async-domain`                            | `src/modules/*/domain.ts`                    |
| D3・P3 のうち、時刻と乱数の直接取得、旧 A5 | `no-restricted-globals`、`no-restricted-properties` | `src/modules/**`、`src/adapters/outbound/**` |
| 旧 D4（モジュール内の文面）                | `review/no-user-text`                               | `src/modules/**`                             |
| 旧 D5（`optional` と `nullable` の重ね）   | `review/no-optional-nullable`                       | `src/**`                                     |
| A1 のうち、`error` を持つオブジェクト      | `review/no-error-object`                            | `src/**`                                     |
| P1 のうち、型アサーション                  | `review/no-type-assertion`                          | `src/**`                                     |

画面（`web/`）では次をlintが検査する。

| 内容                                                          | ルール                                                    | 対象                                                               |
| ------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------ |
| 層の向き（機能どうし、`app/`、`data/`、`domain/`、`shared/`） | `no-restricted-imports`                                   | `web/src/**`                                                       |
| コアからのデータ取得（`@/data`、TanStack Query）              | `no-restricted-imports`                                   | `web/src/features/**`（`query.ts`・`action.ts`・`*Page.tsx` 以外） |
| コアでの `fetch`・`window`・`document`・時刻・乱数            | `no-restricted-globals`、`no-restricted-properties`       | `web/src/features/**`（シェル以外）、`domain/`、`shared/lib/`      |
| `optional` と `nullable` の重ね、型アサーション               | `review/no-optional-nullable`、`review/no-type-assertion` | `web/src/**`                                                       |

D4、D5、A5 はlintに移したため欠番にしている。lintを `oxlint-disable` で止めている箇所は、止める理由がコメントにあるかをレビューで確認する。

## 項目の書式

各項目は次の4点で構成する。

- **確認**: 満たすべきこと。
- **兆候**: 違反が疑われるコードの形。検索の手がかりにする。
- **直し方**: このリポジトリでの定石と参考になる実装。
- **対象外**: 指摘しない場合。

## 項目を増やす時

同じ種類の指摘が2回出たら項目にする。項目IDは変更しない。不要になった項目は削除し、IDを再利用しない。lintや型で機械的に防げるようになった項目は、チェックリストから外して設定に移す。
