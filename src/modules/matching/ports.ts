import type { ItemId, Listing } from "../item/domain.ts";
import type { ProposalId } from "../exchange/domain.ts";
import type { Pair } from "./domain.ts";

export type MatchingRepository = {
  around: (
    itemId: ItemId,
    targetId?: ItemId,
  ) => Promise<{ item: Listing; others: Array<Listing> } | null>;
  proposeStillValid: (
    pairs: ReadonlyArray<{ id: ProposalId; members: Pair }>,
    createdAt: number,
  ) => Promise<Array<ProposalId>>;
};
