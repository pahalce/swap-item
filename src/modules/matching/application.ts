import { cycles } from "./domain.ts";
import type { MatchingRepository } from "./ports.ts";

export function createSearch(
  repository: MatchingRepository,
  hash: (signature: string) => Promise<string>,
  now: () => number,
) {
  return async () => {
    const listings = await repository.listings();
    const known = await repository.knownIds();
    let added = 0;
    for (const members of cycles(listings)) {
      const id = await hash(members.map((item) => item.give + "." + item.revision).join("_"));
      if (known.has(id)) {
        continue;
      }
      await repository.propose(id, now(), members);
      if (++added >= 30) {
        break;
      }
    }
  };
}
