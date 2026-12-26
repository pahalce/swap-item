import type { ProposalId } from "../exchange/domain.ts";
import type { ItemId } from "../item/domain.ts";
import { maxPendingPerItem, searchSteps } from "./domain.ts";
import type { MatchingRepository } from "./ports.ts";

const limits = { steps: 10_000, attempts: 40, created: 30 };

export function createSearch(
  repository: MatchingRepository,
  hash: (signature: string) => Promise<ProposalId>,
  now: () => number,
  budget = limits,
) {
  return async () => {
    const after = await repository.loadPosition();
    const listings = await repository.listings();
    const pending = new Map(listings.map((item) => [item.id, item.pending]));
    const available = (id: ItemId) => (pending.get(id) ?? 0) < maxPendingPerItem;
    let steps = 0;
    let attempts = 0;
    let added = 0;
    for (const { position, cycle } of searchSteps(listings, after, available)) {
      steps++;
      if (cycle) {
        attempts++;
        const id = await hash(
          cycle
            .map(
              (item) =>
                item.give +
                "." +
                item.revision +
                (item.matched.kind === "interest" ? "." + item.matched.interestId : ""),
            )
            .join("_"),
        );
        if (await repository.proposeIfStillValid(id, now(), cycle)) {
          added++;
          for (const { give } of cycle) {
            pending.set(give, (pending.get(give) ?? 0) + 1);
          }
        }
      }
      if (added >= budget.created || attempts >= budget.attempts || steps >= budget.steps) {
        await repository.savePosition(position);
        return;
      }
    }
    if (after) {
      await repository.savePosition(null);
    }
  };
}
