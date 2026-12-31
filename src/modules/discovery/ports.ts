import type { InferOutput } from "valibot";
import type { ItemId } from "../item/domain.ts";
import type { ProposalId } from "../exchange/domain.ts";
import type { OwnerId } from "../shared/domain.ts";
import type {
  browseTerms,
  candidateTerms,
  Card,
  Interest,
  InterestInput,
  liked,
  pair,
  resultItem,
  searchTerms,
  viewpoint,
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
  isOffered: (owner: OwnerId, itemId: ItemId) => Promise<boolean>;
  register: (owner: OwnerId, pair: InterestInput, id: string) => Promise<boolean>;
  remove: (owner: OwnerId, pair: InterestInput) => Promise<boolean>;
  openMatch: (owner: OwnerId, pair: InterestInput) => Promise<ProposalId | null>;
  undecidedWithOneExtra: (owner: OwnerId, itemId: ItemId, limit: number) => Promise<Array<Card>>;
  wantingMineWithOneExtra: (
    owner: OwnerId,
    itemId: ItemId,
    query: ReturnType<typeof candidateTerms>,
  ) => Promise<Array<ResultItem>>;
  liked: (owner: OwnerId, itemId: ItemId) => Promise<Array<InferOutput<typeof liked>>>;
  unansweredPairs: (owner: OwnerId) => Promise<Array<InterestInput>>;
  viewpointOn: (owner: OwnerId, targetId: ItemId) => Promise<InferOutput<typeof viewpoint>>;
  offeredPairs: (owner: OwnerId, targetId: ItemId) => Promise<Array<InferOutput<typeof pair>>>;
  passWithdrawingLike: (
    owner: OwnerId,
    pair: InterestInput,
    now: number,
  ) => Promise<{ passed: boolean; openMatch: ProposalId | null }>;
  hasPassed: (owner: OwnerId, itemId: ItemId) => Promise<boolean>;
  forgetPasses: (owner: OwnerId, targetId: ItemId | "all") => Promise<void>;
  interests: (owner: OwnerId) => Promise<Array<Interest>>;
};
