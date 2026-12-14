import { strictObject } from "valibot";
import { removeItem, setConditions } from "../../../modules/item/domain.ts";
import { ok } from "../../../modules/shared/domain.ts";
import { conditionWarnings, describeItem } from "../messages.ts";
import { operation } from "../operation.ts";

export const itemOperations = [
  operation(
    "list_items",
    {
      description:
        "本人の登録品・交換条件・成立状況を確認する。preferenceは本人の希望メモ。探索条件と区別し、メモをもとに候補を提案する。statusはdraft（条件未設定で探索・検索の対象外）、private（自動探索の対象だが検索非公開）、listed（自動探索と検索の対象）、exchanged（交換済み）。nextActionsは未完了の手順。",
      inputSchema: strictObject({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input, actions) => ok((await actions.listItems()).map(describeItem)),
  ),
  operation(
    "set_conditions",
    {
      description:
        '希望を日本語タグの完全一致で表現。英語のタグ（camera等）は日本語の品と一致しないため使わない。例 [["カメラ","美品"],["双眼鏡"]] は美品のカメラまたは双眼鏡。事前にbrowse_itemsやsearch_itemsで実際のタグの表記を確かめるとよい。表せない条件は省略せず本人に確認する。変更すると未成立の関連提案は無効になる。初回は画像・説明・タグを登録者の商品一覧に公開することを伝える。searchable=falseで検索非公開、以後は省略すると公開設定を維持。個別候補は別途管理。結果は品の状態(status, nextActions)。他の利用者の公開中の品に一致しない希望があればwarningsで示すので、本人に伝えて表記を見直す。',
      inputSchema: setConditions,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (input, actions) => {
      const result = await actions.setConditions(input);
      return result.ok
        ? ok({ ...describeItem(result.value.item), ...conditionWarnings(result.value.unmatched) })
        : result;
    },
  ),
  operation(
    "remove_item",
    {
      description:
        "本人の未交換の品を削除する。登録ミスや不要になった品を本人が削除したいと明示した時だけ、対象の品を示して確認してから実行する。取り消せない。その品を含む提案（回答待ちを含む）と交換候補も削除され、他の参加者の提案一覧からも消える。交換済みの品は削除できない。一時的に検索から外すだけならset_conditionsでsearchable=falseにする。",
      inputSchema: removeItem,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (input, actions) => actions.removeItem(input),
  ),
];
