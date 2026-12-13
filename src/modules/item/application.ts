import { is } from "valibot";
import type { InferOutput } from "valibot";
import {
  normalize,
  normalizeCriteria,
  listing,
  maxActiveItems,
  searchText,
  withStatus,
} from "./domain.ts";
import type { registerItem, setConditions } from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

export function itemActions(
  repository: ItemRepository,
  newId: () => string,
  owner: string,
  now: () => number,
) {
  return {
    async register({
      description,
      photo,
      tags,
      alternatives,
      searchable,
    }: InferOutput<typeof registerItem>) {
      if (!description && !photo) {
        return { error: "写真URLまたは説明が必要です" };
      }
      if (searchable !== undefined && !alternatives) {
        return { error: "検索への公開を指定するには交換条件(alternatives)も指定してください" };
      }
      const normalizedTags = normalize(tags);
      if (!is(listing.entries.tags, normalizedTags)) {
        return { error: "正規化後のタグが不正です" };
      }
      const criteria = alternatives ? normalizeCriteria(alternatives) : null;
      if (criteria && !is(listing.entries.criteria, criteria)) {
        return { error: "正規化後の条件が不正です" };
      }
      const item = {
        id: newId(),
        description: description?.trim() ?? null,
        photo: photo ?? null,
        tags: normalizedTags,
        criteria,
      };
      // Like the first set_conditions, conditions publish the item unless the user opts out.
      const listed = criteria !== null && searchable !== false;
      const added = await repository.add({
        ...item,
        owner,
        searchText: listed ? searchText(item.description, item.tags) : null,
        createdAt: now(),
      });
      return added
        ? withStatus({ ...item, exchanged: false, searchable: listed })
        : { error: `未交換の品は1人${maxActiveItems}件までです` };
    },
    listItems: async () => (await repository.inventory(owner)).map(withStatus),
    async setConditions({ itemId, alternatives, searchable }: InferOutput<typeof setConditions>) {
      const criteria = normalizeCriteria(alternatives);
      if (!is(listing.entries.criteria, criteria)) {
        return { error: "正規化後の条件が不正です" };
      }
      if (!(await repository.setCriteria(owner, itemId, criteria, searchable))) {
        return { error: "変更できる品がありません" };
      }
      const item = (await repository.inventory(owner)).find((entry) => entry.id === itemId);
      return item ? withStatus(item) : { error: "変更できる品がありません" };
    },
  };
}
