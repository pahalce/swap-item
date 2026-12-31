import type { InferOutput } from "valibot";
import type { MatchIfMutual } from "../matching/domain.ts";
import { err, ok } from "../shared/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import type { ItemId } from "../item/domain.ts";
import {
  browseTerms,
  candidateTerms,
  deckSize,
  emptySearch,
  relationFrom,
  searchTerms,
} from "./domain.ts";
import type {
  browseInput,
  candidatesInput,
  deckInput,
  InterestInput,
  searchInput,
  swipeInput,
} from "./domain.ts";
import type { DiscoveryRepository } from "./ports.ts";

const page = <T>(rows: ReadonlyArray<T>, limit: number) => ({
  shown: rows.slice(0, limit),
  hasMore: rows.length > limit,
});

export function swipeActions(
  repo: DiscoveryRepository,
  owner: OwnerId,
  matchIfMutual: MatchIfMutual,
  newId: () => string,
  now: () => number,
) {
  return {
    async deck({ itemId }: InferOutput<typeof deckInput>) {
      const [offered, undecided, likes, hasPassed, unansweredPairs] = await Promise.all([
        repo.isOffered(owner, itemId),
        repo.undecidedWithOneExtra(owner, itemId, deckSize),
        repo.liked(owner, itemId),
        repo.hasPassed(owner, itemId),
        repo.unansweredPairs(owner),
      ]);
      const { shown, hasMore } = page(undecided, deckSize);
      return offered
        ? ok({ cards: shown, hasMore, hasPassed, likes, unansweredPairs })
        : err("item_not_offered");
    },
    async relationTo(targetId: ItemId) {
      const [viewpoint, pairs] = await Promise.all([
        repo.viewpointOn(owner, targetId),
        repo.offeredPairs(owner, targetId),
      ]);
      return relationFrom(viewpoint, pairs);
    },
    async decide({ decision, ...pair }: InferOutput<typeof swipeInput>) {
      if (decision === "pass") {
        const { passed, openMatch } = await repo.passWithdrawingLike(owner, pair, now());
        if (!passed) {
          return err("target_unavailable");
        }
        return ok({ match: openMatch && { proposalId: openMatch } });
      }
      if (!(await repo.register(owner, pair, newId()))) {
        const offered = await repo.isOffered(owner, pair.itemId);
        return err(offered ? "interest_unavailable" : "item_not_offered");
      }
      const proposalId = await matchIfMutual(pair);
      return ok({ match: proposalId ? { proposalId } : null });
    },
    async undo({ decision, ...pair }: InferOutput<typeof swipeInput>) {
      if (decision === "pass") {
        await repo.forgetPasses(owner, pair.targetId);
        return ok({ match: null });
      }
      const removed = await repo.remove(owner, pair);
      const proposalId = await repo.openMatch(owner, pair);
      return removed || proposalId
        ? ok({ match: proposalId && { proposalId } })
        : err("interest_not_found");
    },
    forgetPasses: () => repo.forgetPasses(owner, "all"),
  };
}

export function discoveryActions(
  repo: DiscoveryRepository,
  owner: OwnerId,
  matchIfMutual: MatchIfMutual,
  newId: () => string,
) {
  return {
    async searchItems(input: InferOutput<typeof searchInput>) {
      const query = searchTerms(input);
      if (!query.terms.length && !query.tags.length) {
        return err("search_terms_required");
      }
      const rows = await repo.searchWithOneExtra(owner, query);
      const { shown, hasMore } = page(rows, query.limit);
      const result = {
        items: shown,
        nextOffset: hasMore ? query.offset + query.limit : null,
      };
      if (rows.length || query.offset) {
        return ok({ ...result, empty: null });
      }
      const any = await repo.browseWithOneExtra(owner, browseTerms({ limit: 1 }));
      return ok({ ...result, empty: emptySearch(query, any.length > 0) });
    },
    async browseItems(input: InferOutput<typeof browseInput>) {
      const query = browseTerms(input);
      const { shown, hasMore } = page(await repo.browseWithOneExtra(owner, query), query.limit);
      return { items: shown, hasMore };
    },
    async findExchangeCandidates(input: InferOutput<typeof candidatesInput>) {
      if (!(await repo.isOffered(owner, input.itemId))) {
        return err("item_not_offered");
      }
      const query = candidateTerms(input);
      const rows = await repo.wantingMineWithOneExtra(owner, input.itemId, query);
      const { shown, hasMore } = page(rows, query.limit);
      return ok({ items: shown, hasMore });
    },
    async registerInterest(pair: InterestInput) {
      if (!(await repo.register(owner, pair, newId()))) {
        return err("interest_unavailable");
      }
      return ok({ ...pair, proposalId: await matchIfMutual(pair) });
    },
    async removeInterest(pair: InterestInput) {
      return (await repo.remove(owner, pair)) ? ok(pair) : err("interest_not_found");
    },
    listInterests: () => repo.interests(owner),
  };
}
