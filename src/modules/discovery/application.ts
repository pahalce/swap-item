import type { InferOutput } from "valibot";
import { searchTerms } from "./domain.ts";
import type { InterestInput, searchInput } from "./domain.ts";
import type { DiscoveryRepository } from "./ports.ts";

export function discoveryActions(repo: DiscoveryRepository, owner: string, newId: () => string) {
  return {
    async searchItems(input: InferOutput<typeof searchInput>) {
      const query = searchTerms(input);
      if (!query.terms.length && !query.tags.length) {
        return { error: "検索する語句またはタグを指定してください" };
      }
      const rows = await repo.search(owner, query);
      return {
        items: rows.slice(0, query.limit),
        nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
      };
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
