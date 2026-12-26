import type { ProposalId } from "../exchange/domain.ts";
import { pairsOf, signatureOf } from "./domain.ts";
import type { Propose } from "./domain.ts";
import type { MatchingRepository } from "./ports.ts";

export function createPropose(
  repository: MatchingRepository,
  hash: (signature: string) => Promise<ProposalId>,
  now: () => number,
): Propose {
  return async (itemId, targetId) => {
    const around = await repository.around(itemId, targetId);
    const pairs = around ? pairsOf(around.item, around.others) : [];
    if (!pairs.length) {
      return [];
    }
    const proposals = await Promise.all(
      pairs.map(async (members) => ({ id: await hash(signatureOf(members)), members })),
    );
    return repository.proposeStillValid(proposals, now());
  };
}
