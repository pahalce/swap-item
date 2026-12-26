import type { InferOutput } from "valibot";
import type { ItemId } from "../item/domain.ts";
import type { ProposalId } from "../exchange/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import type {
  browseTerms,
  Candidate,
  Card,
  interest,
  InterestInput,
  liked,
  Mine,
  resultItem,
  searchTerms,
} from "./domain.ts";

type ResultItem = InferOutput<typeof resultItem>;
export type DiscoveryRepository = {
  searchWithOneExtra: (
    owner: OwnerId,
    query: ReturnType<typeof searchTerms>,
  ) => Promise<Array<ResultItem>>;
  browseWithOneExtra: (
    owner: OwnerId,
    query: ReturnType<typeof browseTerms>,
  ) => Promise<Array<ResultItem>>;
  network: (
    owner: OwnerId,
    itemId: ItemId,
  ) => Promise<{ mine: Mine; listings: Array<Candidate> } | null>;
  register: (owner: OwnerId, pair: InterestInput, id: string) => Promise<boolean>;
  remove: (owner: OwnerId, pair: InterestInput) => Promise<boolean>;
  openMatch: (owner: OwnerId, pair: InterestInput) => Promise<ProposalId | null>;
  undecided: (owner: OwnerId, itemId: ItemId) => Promise<Array<Card>>;
  liked: (owner: OwnerId, itemId: ItemId) => Promise<Array<InferOutput<typeof liked>>>;
  pass: (owner: OwnerId, targetId: ItemId, now: number) => Promise<boolean>;
  hasPassed: (owner: OwnerId) => Promise<boolean>;
  forgetPasses: (owner: OwnerId, targetId: ItemId | "all") => Promise<void>;
  interests: (owner: OwnerId) => Promise<Array<InferOutput<typeof interest>>>;
};
