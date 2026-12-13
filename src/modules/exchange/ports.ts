import type { InferOutput } from "valibot";
import type { offer, Participant, recordDecision } from "./domain.ts";

export type ProposalRepository = {
  offers: (
    owner: string,
    recommendationsOnly?: boolean,
  ) => Promise<Array<InferOutput<typeof offer>>>;
  pendingParticipants: (proposalId: string) => Promise<Array<Participant>>;
  // Return false on a concurrent vote or cancellation. Acceptance must also
  // consume the items and close conflicting proposals atomically.
  saveDecision: (change: NonNullable<ReturnType<typeof recordDecision>>) => Promise<boolean>;
};
