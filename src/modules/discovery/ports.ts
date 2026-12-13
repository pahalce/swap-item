import type { InferOutput } from "valibot";
import type { interest, InterestInput, resultItem, searchTerms } from "./domain.ts";

export type DiscoveryRepository = {
  search: (
    excludedOwner: string | null,
    query: ReturnType<typeof searchTerms>,
  ) => Promise<Array<InferOutput<typeof resultItem>>>;
  register: (owner: string, pair: InterestInput, id: string) => Promise<boolean>;
  remove: (owner: string, pair: InterestInput) => Promise<boolean>;
  interests: (owner: string) => Promise<Array<InferOutput<typeof interest>>>;
};
