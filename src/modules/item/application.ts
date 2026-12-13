import { is } from "valibot";
import type { InferOutput } from "valibot";
import {
  conditionWarnings,
  normalize,
  normalizeCriteria,
  listing,
  maxActiveItems,
  searchText,
  withStatus,
} from "./domain.ts";
import type { registerItem, removeItem, setConditions } from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

export function itemActions(
  repository: ItemRepository,
  newId: () => string,
  owner: string,
  now: () => number,
  discardMedia: (photo: string) => Promise<void> = async () => {},
) {
  const warn = async (criteria: Parameters<typeof conditionWarnings>[0] | null) =>
    criteria ? conditionWarnings(criteria, await repository.offered(owner, criteria)) : {};
  return {
    async register(
      {
        videoAnalysis: { title, description, tags },
        preference,
        alternatives,
        searchable,
      }: InferOutput<typeof registerItem>,
      video: string,
    ) {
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
        title: title.trim(),
        description: description.trim(),
        preference: preference?.trim() ?? null,
        photo: null,
        video,
        tags: normalizedTags,
        criteria,
      };
      // Like the first set_conditions, conditions publish the item unless the user opts out.
      const listed = criteria !== null && searchable !== false;
      const added = await repository.add({
        ...item,
        owner,
        searchText: listed ? searchText(item.description, item.tags, item.title) : null,
        createdAt: now(),
      });
      if (!added) {
        return { error: `未交換の品は1人${maxActiveItems}件までです` };
      }
      return {
        ...withStatus({ ...item, exchanged: false, searchable: listed }),
        ...(await warn(criteria)),
      };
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
      return item
        ? { ...withStatus(item), ...(await warn(criteria)) }
        : { error: "変更できる品がありません" };
    },
    async removeItem({ itemId }: InferOutput<typeof removeItem>) {
      const removed = await repository.remove(owner, itemId);
      if (!removed) {
        return { error: "削除できる品がありません。本人の未交換の品のIDを指定してください" };
      }
      if (removed.photo) {
        await discardMedia(removed.photo);
      }
      if (removed.video) {
        await discardMedia(removed.video);
      }
      return { id: itemId, removed: true };
    },
  };
}
