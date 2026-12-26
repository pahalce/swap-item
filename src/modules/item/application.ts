import type { InferOutput } from "valibot";
import type { CaptureGate } from "../capture/domain.ts";
import type { Propose } from "../matching/domain.ts";
import { err, ok } from "../shared/domain.ts";
import type { OwnerId, Result } from "../shared/domain.ts";
import { draftItem, toCriteria, unmatchedAlternatives } from "./domain.ts";
import type {
  ActiveItem,
  Criteria,
  ItemId,
  registerItem,
  removeItem,
  setConditions,
  Tags,
} from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

export function itemActions(
  repository: ItemRepository,
  owner: OwnerId,
  propose: Propose,
  now: () => number,
  discardMedia: (media: string) => Promise<void> = async () => {},
) {
  const unmatched = async (wanted: Criteria) =>
    unmatchedAlternatives(wanted, await repository.offeredByOthers(owner, wanted));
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
    ): Promise<
      Result<
        { item: ActiveItem; unmatched: Array<Tags> },
        "invalid_tags" | "invalid_criteria" | "item_limit_reached" | "stale_confirmation"
      >
    > {
      const item = draftItem(input, source);
      if (!item.ok) {
        return item;
      }
      const outcome = await repository.add({ ...item.value, owner, createdAt: now() }, source.gate);
      if (outcome !== "added") {
        return err(outcome === "limit_reached" ? "item_limit_reached" : "stale_confirmation");
      }
      await propose(item.value.id).catch((error: unknown) => {
        console.error("Matching after registration failed", error);
      });
      return ok({
        item: item.value,
        unmatched: item.value.status === "draft" ? [] : await unmatched(item.value.criteria),
      });
    },
    listItems: () => repository.inventory(owner),
    async setConditions({ itemId, alternatives, searchable }: InferOutput<typeof setConditions>) {
      const wanted = toCriteria(alternatives);
      if (!wanted.ok) {
        return wanted;
      }
      if (
        !(await repository.setCriteriaAndCancelProposals(owner, itemId, wanted.value, searchable))
      ) {
        return err(await whyUnchanged(itemId));
      }
      await propose(itemId);
      const item = (await repository.inventory(owner)).find((entry) => entry.id === itemId);
      return item ? ok({ item, unmatched: await unmatched(wanted.value) }) : err("item_not_found");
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
