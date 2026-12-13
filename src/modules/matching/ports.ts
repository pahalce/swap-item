import type { Listing } from "../item/domain.ts";
import type { Cycle } from "./domain.ts";

export type MatchingRepository = {
  listings: () => Promise<Array<Listing>>;
  knownIds: () => Promise<ReadonlySet<string>>;
  propose: (id: string, createdAt: number, members: Cycle) => Promise<void>;
};
