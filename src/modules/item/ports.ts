import type { CaptureGate } from "../capture/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import type { ActiveItem, Criteria, Item, ItemId } from "./domain.ts";

export type ItemRepository = {
  add: (
    item: ActiveItem & { owner: OwnerId; createdAt: number },
    consumedGate?: CaptureGate,
  ) => Promise<"added" | "limit_reached" | "gate_closed">;
  inventory: (owner: OwnerId) => Promise<Array<Item>>;
  setCriteriaAndCancelProposals: (
    owner: OwnerId,
    id: ItemId,
    criteria: Criteria,
    searchable?: boolean,
  ) => Promise<boolean>;
  offeredByOthers: (owner: OwnerId, criteria: Criteria) => Promise<Array<boolean>>;
  removeWithProposals: (
    owner: OwnerId,
    id: ItemId,
  ) => Promise<{ photo: string | null; video: string | null } | "not_removed" | null>;
};
