import type { InferOutput } from "valibot";
import { toCriteria } from "../item/domain.ts";
import { err, ok } from "../shared/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import {
  browseTerms,
  dealDeck,
  describeCards,
  emptySearch,
  exchangeCandidates,
  matchOf,
  simulateMatching,
  searchTerms,
} from "./domain.ts";
import type {
  browseInput,
  candidatesInput,
  deckInput,
  InterestInput,
  searchInput,
  swipeInput,
  simulationInput,
} from "./domain.ts";
import type { DiscoveryRepository } from "./ports.ts";

export function swipeActions(
  repo: DiscoveryRepository,
  owner: OwnerId,
  newId: () => string,
  now: () => number,
) {
  return {
    async deck({ itemId }: InferOutput<typeof deckInput>) {
      const [network, undecided, likes, hasPassed] = await Promise.all([
        repo.network(owner, itemId),
        repo.undecided(owner, itemId),
        repo.liked(owner, itemId),
        repo.hasPassed(owner),
      ]);
      return network
        ? ok({
            ...dealDeck(network.mine, network.listings, undecided),
            hasPassed,
            likes: describeCards(network.mine, network.listings, likes),
          })
        : err("item_not_found");
    },
    async decide({ decision, ...pair }: InferOutput<typeof swipeInput>) {
      if (decision === "pass") {
        const withdrawEarlierLike = () => repo.remove(owner, pair);
        await withdrawEarlierLike();
        return (await repo.pass(owner, pair.targetId, now()))
          ? ok({ match: null })
          : err("target_unavailable");
      }
      const registered = await repo.register(owner, pair, newId());
      const network = await repo.network(owner, pair.itemId);
      if (!network) {
        return err("item_not_found");
      }
      return registered
        ? ok({ match: matchOf(network.mine, network.listings, pair.targetId) })
        : err("interest_unavailable");
    },
    async undo({ decision, ...pair }: InferOutput<typeof swipeInput>) {
      if (decision === "pass") {
        await repo.forgetPasses(owner, pair.targetId);
        return ok(pair);
      }
      return (await repo.remove(owner, pair)) ? ok(pair) : err("interest_not_found");
    },
    forgetPasses: () => repo.forgetPasses(owner, "all"),
  };
}

export function discoveryActions(repo: DiscoveryRepository, owner: OwnerId, newId: () => string) {
  return {
    async searchItems(input: InferOutput<typeof searchInput>) {
      const query = searchTerms(input);
      if (!query.terms.length && !query.tags.length) {
        return err("search_terms_required");
      }
      const rows = await repo.searchWithOneExtra(owner, query);
      const result = {
        items: rows.slice(0, query.limit),
        nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
      };
      if (rows.length || query.offset) {
        return ok({ ...result, empty: null });
      }
      const any = await repo.browseWithOneExtra(owner, browseTerms({ limit: 1 }));
      return ok({ ...result, empty: emptySearch(query, any.length > 0) });
    },
    async browseItems(input: InferOutput<typeof browseInput>) {
      const query = browseTerms(input);
      const rows = await repo.browseWithOneExtra(owner, query);
      return { items: rows.slice(0, query.limit), hasMore: rows.length > query.limit };
    },
    async findExchangeCandidates({ itemId, ...options }: InferOutput<typeof candidatesInput>) {
      const network = await repo.network(owner, itemId);
      return network
        ? ok(exchangeCandidates(network.mine, network.listings, options))
        : err("item_not_found");
    },
    async simulateMatching({
      itemId,
      alternatives,
      includeMultiParty,
    }: InferOutput<typeof simulationInput>) {
      const criteria = toCriteria(alternatives);
      if (!criteria.ok) {
        return criteria;
      }
      const network = await repo.network(owner, itemId);
      return network
        ? ok(simulateMatching(network.mine, network.listings, criteria.value, includeMultiParty))
        : err("item_not_found");
    },
    async registerInterest(pair: InterestInput) {
      return (await repo.register(owner, pair, newId())) ? ok(pair) : err("interest_unavailable");
    },
    async removeInterest(pair: InterestInput) {
      return (await repo.remove(owner, pair)) ? ok(pair) : err("interest_not_found");
    },
    listInterests: () => repo.interests(owner),
  };
}
