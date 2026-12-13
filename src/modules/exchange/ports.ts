import type { OwnerId } from "../shared/domain.ts";
import type { Offer, Participant, ProposalId, recordDecision } from "./domain.ts";

type Change = Extract<ReturnType<typeof recordDecision>, { ok: true }>["value"];
export type ProposalRepository = {
  offers: (owner: OwnerId, recommendationsOnly?: boolean) => Promise<Array<Offer>>;
  pendingParticipants: (proposalId: ProposalId) => Promise<Array<Participant>>;
  // Return false on a concurrent vote or cancellation. Acceptance must also
  // consume the items and close conflicting proposals atomically.
  saveDecision: (change: Change) => Promise<boolean>;
};
