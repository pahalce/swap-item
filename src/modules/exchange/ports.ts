import type { OwnerId } from "../shared/domain.ts";
import type { Change, Offer, Participant, ProposalId } from "./domain.ts";

export type ProposalRepository = {
  offers: (owner: OwnerId, latestUnansweredOnly?: boolean) => Promise<Array<Offer>>;
  countUnanswered: (owner: OwnerId) => Promise<number>;
  pendingParticipants: (proposalId: ProposalId) => Promise<Array<Participant>>;
  saveDecisionIfVotesUnchanged: (change: Change) => Promise<boolean>;
};
