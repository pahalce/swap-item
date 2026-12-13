import { is } from "valibot";
import type { InferOutput } from "valibot";
import { normalize, normalizeCriteria, listing } from "./domain.ts";
import type { registerItem, setConditions } from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

export function itemActions(repository: ItemRepository, newId: () => string, owner: string) {
  return {
    async register({ description, photo, tags }: InferOutput<typeof registerItem>) {
      if (!description && !photo) {
        return { error: "写真URLまたは説明が必要です" };
      }
      const normalizedTags = normalize(tags);
      if (!is(listing.entries.tags, normalizedTags)) {
        return { error: "正規化後のタグが不正です" };
      }
      const id = newId();
      await repository.add({
        id,
        owner,
        description: description?.trim() ?? null,
        photo: photo ?? null,
        tags: normalizedTags,
      });
      return { id };
    },
    listItems: () => repository.inventory(owner),
    async setConditions({ itemId, alternatives }: InferOutput<typeof setConditions>) {
      const criteria = normalizeCriteria(alternatives);
      if (!is(listing.entries.criteria, criteria)) {
        return { error: "正規化後の条件が不正です" };
      }
      return (await repository.setCriteria(owner, itemId, criteria))
        ? { itemId, criteria }
        : { error: "変更できる品がありません" };
    },
  };
}
