import type { InferOutput } from "valibot";
import type { CaptureGate } from "../capture/domain.ts";
import { err, ok } from "../shared/domain.ts";
import type { OwnerId, Result } from "../shared/domain.ts";
import { draftItem } from "./domain.ts";
import type { Item, ItemId, registerItem, removeItem, setVisibility } from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

export function itemActions(
  repository: ItemRepository,
  owner: OwnerId,
  now: () => number,
  discardMedia: (media: string) => Promise<void> = async () => {},
) {
  const whyUnchanged = async (id: ItemId) =>
    (await repository.inventory(owner)).some(
      (item) => item.id === id && item.status === "exchanged",
    )
      ? "item_exchanged"
      : "item_not_found";
  return {
    async register(
      input: InferOutput<typeof registerItem>,
      source: { id: ItemId; video: string; photo: string | null; gate: CaptureGate },
    ): Promise<Result<Item, "invalid_tags" | "item_limit_reached" | "stale_confirmation">> {
      const item = draftItem(input, source);
      if (!item.ok) {
        return item;
      }
      const outcome = await repository.add({ ...item.value, owner, createdAt: now() }, source.gate);
      if (outcome !== "added") {
        return err(outcome === "limit_reached" ? "item_limit_reached" : "stale_confirmation");
      }
      return item;
    },
    listItems: () => repository.inventory(owner),
    async setVisibility({ itemId, searchable }: InferOutput<typeof setVisibility>) {
      const changed = searchable
        ? await repository.publish(owner, itemId)
        : await repository.hideWithLikes(owner, itemId);
      if (!changed) {
        return err(await whyUnchanged(itemId));
      }
      const item = (await repository.inventory(owner)).find((entry) => entry.id === itemId);
      return item ? ok(item) : err("item_not_found");
    },
    async removeItem({ itemId }: InferOutput<typeof removeItem>) {
      const removed = await repository.removeWithProposals(owner, itemId);
      if (!removed) {
        return err(await whyUnchanged(itemId));
      }
      if (removed === "not_removed") {
        return err("removal_failed");
      }
      if (removed.photo) {
        await discardMedia(removed.photo);
      }
      if (removed.video) {
        await discardMedia(removed.video);
      }
      return ok({ id: itemId, removed: true });
    },
  };
}
