import { strictObject } from "valibot";
import { removeItem, setPreference, setVisibility } from "../../../modules/item/domain.ts";
import { ok } from "../../../modules/shared/domain.ts";
import { describeItem } from "../messages.ts";
import { operation, withNextSteps } from "../operation.ts";

export const itemOperations = [
  operation(
    "list_items",
    {
      description:
        "本人の登録品と公開・成立の状況を確認する。preferenceは本人だけに見える希望メモで、ほしい品を探す時の手がかりにする。",
      inputSchema: strictObject({}),
      annotations: { readOnlyHint: true },
    },
    async (_, actions) => {
      const items = await actions.listItems();
      return withNextSteps(
        actions,
        ok({ items: items.map((item) => describeItem(actions.origin, item)) }),
      );
    },
  ),
  operation(
    "set_visibility",
    {
      description:
        "本人の未交換の品を公開するか決める。searchable=trueの前に、元動画（音声を含む）または写真・タイトル・説明・タグがログインした利用者全員に見えることを伝え、同意を得る。searchable=falseにすると、相手がこの品に付けた「ほしい」と、この品の未成立のマッチはなくなり、公開し直しても戻らない。",
      inputSchema: setVisibility,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async (input, actions) => {
      const result = await actions.setVisibility(input);
      return withNextSteps(
        actions,
        result.ok ? ok(describeItem(actions.origin, result.value)) : result,
      );
    },
  ),
  operation(
    "set_preference",
    {
      description: "本人の未交換の品の希望メモを置き換える。",
      inputSchema: setPreference,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async (input, actions) => {
      const result = await actions.setPreference(input);
      return withNextSteps(
        actions,
        result.ok ? ok(describeItem(actions.origin, result.value)) : result,
      );
    },
  ),
  operation(
    "remove_item",
    {
      description:
        "本人の未交換の品を削除する。登録ミスや不要になった品を本人が削除したいと明示した時だけ、対象の品を示して確認してから実行する。取り消せない。その品を含むマッチ（返事待ちを含む）と「ほしい」も削除され、相手のマッチの一覧からも消える。交換済みの品は削除できない。一時的に公開をやめるだけならset_visibilityでsearchable=falseにする。",
      inputSchema: removeItem,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async (input, actions) => withNextSteps(actions, await actions.removeItem(input)),
  ),
];
