import type { OwnerId } from "../shared/domain.ts";
import type { Change, Offer, Participant, ProposalId } from "./domain.ts";

export type ProposalRepository = {
  offers: (owner: OwnerId, recommendationsOnly?: boolean) => Promise<Array<Offer>>;
  // Proposals that wait for this owner's answer.
  unanswered: (owner: OwnerId) => Promise<number>;
  pendingParticipants: (proposalId: ProposalId) => Promise<Array<Participant>>;
  // Return false on a concurrent vote or cancellation. Acceptance must also
  // consume the items and close conflicting proposals atomically.
  saveDecision: (change: Change) => Promise<boolean>;
};
