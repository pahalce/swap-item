import type { ItemId } from "../item/domain.ts";
import type { Digest } from "../shared/domain.ts";
import type { Capture, Draft } from "./domain.ts";

// Every write rechecks its precondition in the same statement and returns false
// when a concurrent request or expiry got there first.
export type CaptureStore = {
  create: (capture: { id: Digest; key: Digest; expiresAt: number }) => Promise<void>;
  // The unexpired capture; with a key, only if it was issued to that key.
  find: (id: Digest, now: number, key?: Digest) => Promise<Capture | null>;
  // A capture holds one video.
  attach: (id: Digest, videoId: ItemId, now: number) => Promise<boolean>;
  // Replaces any access issued earlier for the same capture.
  grant: (access: {
    capture: Digest;
    key: Digest;
    access: Digest;
    validUntil: number;
    now: number;
  }) => Promise<boolean>;
  resolve: (access: Digest, now: number) => Promise<ItemId | null>;
  markViewed: (access: Digest) => Promise<void>;
  // Stores the draft and replaces the approval, only once the video was viewed.
  saveReview: (review: {
    capture: Digest;
    key: Digest;
    draft: Draft;
    approval: Digest;
    now: number;
  }) => Promise<boolean>;
  expire: (now: number) => Promise<void>;
  // Videos whose capture is gone. They stay recorded until their file is deleted.
  abandoned: (limit: number) => Promise<Array<{ capture: Digest; videoId: ItemId }>>;
  forget: (captures: Array<Digest>) => Promise<void>;
};
