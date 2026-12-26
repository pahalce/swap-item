import type { ProposalId } from "../exchange/domain.ts";
import type { Pair } from "./domain.ts";

export type MatchingRepository = {
  matchIfMutual: (pair: Pair, newId: ProposalId, createdAt: number) => Promise<ProposalId | null>;
};
