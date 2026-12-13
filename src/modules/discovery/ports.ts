import type { InferOutput } from "valibot";
import type {
  browseTerms,
  Candidate,
  interest,
  InterestInput,
  Mine,
  resultItem,
  searchTerms,
} from "./domain.ts";

type ResultItem = InferOutput<typeof resultItem>;
export type DiscoveryRepository = {
  search: (owner: string, query: ReturnType<typeof searchTerms>) => Promise<Array<ResultItem>>;
  // Returns up to limit + 1 published items of other owners.
  browse: (owner: string, query: ReturnType<typeof browseTerms>) => Promise<Array<ResultItem>>;
  // The owner's unexchanged item and every other listing with conditions, published or not.
  network: (
    owner: string,
    itemId: string,
  ) => Promise<{ mine: Mine; listings: Array<Candidate> } | null>;
  register: (owner: string, pair: InterestInput, id: string) => Promise<boolean>;
  remove: (owner: string, pair: InterestInput) => Promise<boolean>;
  interests: (owner: string) => Promise<Array<InferOutput<typeof interest>>>;
};
