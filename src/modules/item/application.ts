import type { InferOutput } from "valibot";
import type { CaptureGate } from "../capture/domain.ts";
import { err, ok } from "../shared/domain.ts";
import type { OwnerId, Result } from "../shared/domain.ts";
import { draftItem, toPreference } from "./domain.ts";
import type {
  Item,
  ItemDraft,
  ItemId,
  OwnerChoice,
  removeItem,
  setPreference,
  setVisibility,
} from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

export function itemActions(
  repository: ItemRepository,
  owner: OwnerId,
  now: () => number,
  discardMedia: (id: ItemId) => Promise<void>,
) {
  const whyUnchanged = async (id: ItemId) =>
    (await repository.inventory(owner)).some(
      (item) => item.id === id && item.status === "exchanged",
    )
      ? "item_exchanged"
      : "item_not_found";
  const itemAfter = async (id: ItemId, changed: boolean) => {
    if (!changed) {
      return err(await whyUnchanged(id));
    }
    const item = (await repository.inventory(owner)).find((entry) => entry.id === id);
    return item ? ok(item) : err("item_not_found");
  };
  return {
    async register(
      draft: ItemDraft,
      choice: OwnerChoice,
      source: { id: ItemId; video: string; photo: string | null; gate: CaptureGate },
    ): Promise<Result<Item, "item_limit_reached" | "stale_confirmation">> {
      const item = draftItem(draft, choice, source);
      const outcome = await repository.add({ ...item, owner, createdAt: now() }, source.gate);
      if (outcome !== "added") {
        return err(outcome === "limit_reached" ? "item_limit_reached" : "stale_confirmation");
      }
      return ok(item);
    },
    listItems: () => repository.inventory(owner),
    async setVisibility({ itemId, searchable }: InferOutput<typeof setVisibility>) {
      const changed = searchable
        ? await repository.publish(owner, itemId)
        : await repository.hideWithLikes(owner, itemId);
      return itemAfter(itemId, changed);
    },
    async setPreference({ itemId, preference }: InferOutput<typeof setPreference>) {
      const changed = await repository.replacePreference(owner, itemId, toPreference(preference));
      return itemAfter(itemId, changed);
    },
    async removeItem({ itemId }: InferOutput<typeof removeItem>) {
      const removed = await repository.removeWithProposals(owner, itemId);
      if (removed === "not_found") {
        return err(await whyUnchanged(itemId));
      }
      if (removed === "not_removed") {
        return err("removal_failed");
      }
      await discardMedia(itemId);
      return ok({ id: itemId, removed: true });
    },
  };
}
