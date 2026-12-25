import type { CaptureGate } from "../capture/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import type { ActiveItem, Criteria, Item, ItemId } from "./domain.ts";

export type ItemRepository = {
  // Insert unless the owner already holds maxActiveItems unexchanged items.
  // With a gate, insert only while that capture's approval is current, and consume
  // the capture in the same transaction; "gate_closed" means it no longer was.
  add: (
    item: ActiveItem & { owner: OwnerId; createdAt: number },
    gate?: CaptureGate,
  ) => Promise<"added" | "limit_reached" | "gate_closed">;
  inventory: (owner: OwnerId) => Promise<Array<Item>>;
  // Changing criteria also invalidates pending proposals in the same transaction.
  // False when the item is not the owner's or is already exchanged.
  setCriteria: (
    owner: OwnerId,
    id: ItemId,
    criteria: Criteria,
    searchable?: boolean,
  ) => Promise<boolean>;
  // For each alternative, whether another owner's published, unexchanged item has all its tags.
  offered: (owner: OwnerId, criteria: Criteria) => Promise<Array<boolean>>;
  // Deletes the owner's unexchanged item, every proposal it appears in and its interests,
  // atomically. Returns the removed item's media references, or null when the
  // item is not the owner's or is already exchanged. "not_removed" means the store failed
  // or a new proposal got in the way: the item is untouched and the call can be repeated.
  remove: (
    owner: OwnerId,
    id: ItemId,
  ) => Promise<{ photo: string | null; video: string | null } | "not_removed" | null>;
};
