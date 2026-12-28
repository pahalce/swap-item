import type { ItemDraft, ItemId } from "../item/domain.ts";
import type { Digest, OwnerId } from "../shared/domain.ts";
import type { Capture } from "./domain.ts";

type StillAllowed = boolean;

export type CaptureStore = {
  create: (capture: { id: Digest; owner: OwnerId; expiresAt: number }) => Promise<void>;
  findUnexpired: (id: Digest, now: number, owner?: OwnerId) => Promise<Capture | null>;
  attachFirstVideo: (video: {
    capture: Digest;
    videoId: ItemId;
    still: boolean;
    now: number;
  }) => Promise<StillAllowed>;
  replaceAccess: (access: {
    capture: Digest;
    owner: OwnerId;
    access: Digest;
    validUntil: number;
    now: number;
  }) => Promise<StillAllowed>;
  resolve: (access: Digest, now: number) => Promise<ItemId | null>;
  markViewed: (access: Digest) => Promise<void>;
  saveViewedReview: (review: {
    capture: Digest;
    owner: OwnerId;
    draft: ItemDraft;
    approval: Digest;
    now: number;
  }) => Promise<StillAllowed>;
  expire: (now: number) => Promise<void>;
  videosWithoutCapture: (limit: number) => Promise<Array<{ capture: Digest; videoId: ItemId }>>;
  forgetDeletedVideos: (captures: Array<Digest>) => Promise<void>;
};
