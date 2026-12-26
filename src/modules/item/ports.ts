import type { CaptureGate } from "../capture/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import type { Item, ItemId } from "./domain.ts";

export type ItemRepository = {
  add: (
    item: Item & { owner: OwnerId; createdAt: number },
    consumedGate?: CaptureGate,
  ) => Promise<"added" | "limit_reached" | "gate_closed">;
  inventory: (owner: OwnerId) => Promise<Array<Item>>;
  publish: (owner: OwnerId, id: ItemId) => Promise<boolean>;
  hideWithLikes: (owner: OwnerId, id: ItemId) => Promise<boolean>;
  removeWithProposals: (
    owner: OwnerId,
    id: ItemId,
  ) => Promise<{ photo: string | null; video: string | null } | "not_removed" | null>;
};
