import type { ProposalId } from "../exchange/domain.ts";
import type { ItemId } from "../item/domain.ts";

export type Pair = { itemId: ItemId; targetId: ItemId };
export type MatchIfMutual = (pair: Pair) => Promise<ProposalId | null>;

export type MatchingReport = {
  checkedAt: number;
  searching: number;
  unpublished: number;
  unanswered: number;
  waiting: number;
  exchanged: number;
};
