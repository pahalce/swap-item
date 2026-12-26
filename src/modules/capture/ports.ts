import type { ItemId } from "../item/domain.ts";
import type { Digest, OwnerId } from "../shared/domain.ts";
import type { Capture, Draft } from "./domain.ts";

// Every write rechecks its precondition in the same statement and returns false
// when a concurrent request or expiry got there first.
export type CaptureStore = {
  create: (capture: { id: Digest; owner: OwnerId; expiresAt: number }) => Promise<void>;
  // The unexpired capture; with an owner, only if it is theirs.
  find: (id: Digest, now: number, owner?: OwnerId) => Promise<Capture | null>;
  // A capture holds one video.
  attach: (id: Digest, videoId: ItemId, now: number) => Promise<boolean>;
  // Replaces any access issued earlier for the same capture.
  grant: (access: {
    capture: Digest;
    owner: OwnerId;
    access: Digest;
    validUntil: number;
    now: number;
  }) => Promise<boolean>;
  resolve: (access: Digest, now: number) => Promise<ItemId | null>;
  markViewed: (access: Digest) => Promise<void>;
  // Stores the draft and replaces the approval, only once the video was viewed.
  saveReview: (review: {
    capture: Digest;
    owner: OwnerId;
    draft: Draft;
    approval: Digest;
    now: number;
  }) => Promise<boolean>;
  expire: (now: number) => Promise<void>;
  // Videos whose capture is gone. They stay recorded until their file is deleted.
  abandoned: (limit: number) => Promise<Array<{ capture: Digest; videoId: ItemId }>>;
  forget: (captures: Array<Digest>) => Promise<void>;
};
