import type { Listing } from "../item/domain.ts";
import type { ProposalId } from "../exchange/domain.ts";
import type { Cycle, Position } from "./domain.ts";

export type MatchingRepository = {
  listings: () => Promise<Array<Listing & { pending: number }>>;
  loadPosition: () => Promise<Position | null>;
  savePosition: (position: Position | null) => Promise<void>;
  // Atomically check availability, revisions, pending limits and uniqueness.
  propose: (id: ProposalId, createdAt: number, members: Cycle) => Promise<boolean>;
};
