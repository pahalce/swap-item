import type { InferOutput } from "valibot";
import { toCriteria } from "../item/domain.ts";
import { err, ok } from "../shared/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import {
  browseTerms,
  emptySearch,
  exchangeCandidates,
  simulateMatching,
  searchTerms,
} from "./domain.ts";
import type {
  browseInput,
  candidatesInput,
  simulationInput,
  InterestInput,
  searchInput,
} from "./domain.ts";
import type { DiscoveryRepository } from "./ports.ts";

export function discoveryActions(repo: DiscoveryRepository, owner: OwnerId, newId: () => string) {
  return {
    async searchItems(input: InferOutput<typeof searchInput>) {
      const query = searchTerms(input);
      if (!query.terms.length && !query.tags.length) {
        return err("search_terms_required");
      }
      const rows = await repo.search(owner, query);
      const result = {
        items: rows.slice(0, query.limit),
        nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
      };
      if (rows.length || query.offset) {
        return ok({ ...result, empty: null });
      }
      const any = await repo.browse(owner, browseTerms({ limit: 1 }));
      return ok({ ...result, empty: emptySearch(query, any.length > 0) });
    },
    async browseItems(input: InferOutput<typeof browseInput>) {
      const query = browseTerms(input);
      const rows = await repo.browse(owner, query);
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
