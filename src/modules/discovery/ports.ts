import type { InferOutput } from "valibot";
import type { ItemId } from "../item/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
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
  search: (owner: OwnerId, query: ReturnType<typeof searchTerms>) => Promise<Array<ResultItem>>;
  // Returns up to limit + 1 published items of other owners.
  browse: (owner: OwnerId, query: ReturnType<typeof browseTerms>) => Promise<Array<ResultItem>>;
  // The owner's unexchanged item and every other listing with conditions, published or not.
  network: (
    owner: OwnerId,
    itemId: ItemId,
  ) => Promise<{ mine: Mine; listings: Array<Candidate> } | null>;
  register: (owner: OwnerId, pair: InterestInput, id: string) => Promise<boolean>;
  remove: (owner: OwnerId, pair: InterestInput) => Promise<boolean>;
  interests: (owner: OwnerId) => Promise<Array<InferOutput<typeof interest>>>;
};
