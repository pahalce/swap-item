import type { InferOutput } from "valibot";
import { browseTerms, exchangeCandidates, searchHint, searchTerms } from "./domain.ts";
import type { browseInput, candidatesInput, InterestInput, searchInput } from "./domain.ts";
import type { DiscoveryRepository } from "./ports.ts";

export function discoveryActions(repo: DiscoveryRepository, owner: string, newId: () => string) {
  return {
    async searchItems(input: InferOutput<typeof searchInput>) {
      const query = searchTerms(input);
      if (!query.terms.length && !query.tags.length) {
        return {
          error:
            "検索する語句またはタグを指定してください。条件なしで探す場合はbrowse_itemsを使います",
        };
      }
      const rows = await repo.search(owner, query);
      const result = {
        items: rows.slice(0, query.limit),
        nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
      };
      if (rows.length || query.offset) {
        return result;
      }
      // An empty result is ambiguous: no listings at all, or wording that does not match.
      const any = await repo.browse(owner, browseTerms({ limit: 1 }));
      return { ...result, hint: searchHint(query, any.length > 0) };
    },
    async browseItems(input: InferOutput<typeof browseInput>) {
      const query = browseTerms(input);
      const rows = await repo.browse(owner, query);
      return { items: rows.slice(0, query.limit), hasMore: rows.length > query.limit };
    },
    async findExchangeCandidates({ itemId, ...options }: InferOutput<typeof candidatesInput>) {
      const network = await repo.network(owner, itemId);
      return network
        ? exchangeCandidates(network.mine, network.listings, options)
        : { error: "未交換の本人の品を指定してください" };
    },
    async registerInterest(pair: InterestInput) {
      return (await repo.register(owner, pair, newId()))
        ? pair
        : { error: "交換候補に追加できません。双方の品と条件を確認してください" };
    },
    async removeInterest(pair: InterestInput) {
      return (await repo.remove(owner, pair)) ? pair : { error: "解除できる候補がありません" };
    },
    listInterests: () => repo.interests(owner),
  };
}
