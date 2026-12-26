import type { InferOutput } from "valibot";
import { err, ok } from "../shared/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import { recordDecision } from "./domain.ts";
import type { respondInput } from "./domain.ts";
import type { ProposalRepository } from "./ports.ts";

export function exchangeActions(repository: ProposalRepository, owner: OwnerId) {
  return {
    recommendations: () => repository.offers(owner, true),
    unanswered: () => repository.unanswered(owner),
    listProposals: () => repository.offers(owner),
    async respond(input: InferOutput<typeof respondInput>) {
      // Votes are immutable. Each conflict consumes one remaining vote or closes the proposal.
      let previousVotes = -1;
      for (;;) {
        const participants = await repository.pendingParticipants(input.proposalId);
        const change = recordDecision(participants, owner, input);
        if (!change.ok) {
          return change;
        }
        if (change.value.expectedVotes <= previousVotes) {
          return err("proposal_unavailable");
        }
        if (await repository.saveDecision(change.value)) {
          return ok({ status: change.value.status });
        }
        previousVotes = change.value.expectedVotes;
      }
    },
  };
}
