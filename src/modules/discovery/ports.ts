import type { InferOutput } from "valibot";
import type { ItemId } from "../item/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import type {
  browseTerms,
  Candidate,
  Card,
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
  // Published items of other owners the user has neither passed on nor added as a
  // candidate for this item, newest first.
  undecided: (owner: OwnerId, itemId: ItemId) => Promise<Array<Card>>;
  // Candidates the user added for this item that can still be exchanged, newest first.
  liked: (owner: OwnerId, itemId: ItemId) => Promise<Array<Card>>;
  // False when the target is not another owner's published, unexchanged item.
  // Passing on the same item again succeeds without a second record.
  pass: (owner: OwnerId, targetId: ItemId, now: number) => Promise<boolean>;
  // Whether anything the user passed on can still be exchanged.
  hasPassed: (owner: OwnerId) => Promise<boolean>;
  // Forget one pass, or every pass of the user when no target is given.
  forgetPasses: (owner: OwnerId, targetId: ItemId | null) => Promise<void>;
  interests: (owner: OwnerId) => Promise<Array<InferOutput<typeof interest>>>;
};
