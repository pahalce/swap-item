import type { InferOutput } from "valibot";
import { recordDecision } from "./domain.ts";
import type { respondInput } from "./domain.ts";
import type { ProposalRepository } from "./ports.ts";

export function exchangeActions(repository: ProposalRepository, owner: string) {
  return {
    recommendations: () => repository.offers(owner, true),
    listProposals: () => repository.offers(owner),
    async respond(input: InferOutput<typeof respondInput>) {
      // Votes are immutable. Each conflict consumes one remaining vote or closes the proposal.
      let previousVotes = -1;
      for (;;) {
        const participants = await repository.pendingParticipants(input.proposalId);
        const change = recordDecision(participants, owner, input);
        if (!change || change.expectedVotes <= previousVotes) {
          return { error: "回答できる提案がありません" };
        }
        if (await repository.saveDecision(change)) {
          return { status: change.status };
        }
        previousVotes = change.expectedVotes;
      }
    },
  };
}
