import type { InferOutput } from "valibot";
import { literal, object, picklist, variant } from "valibot";
import { itemId, registerItem, toCriteria, toTags } from "../item/domain.ts";
import type { ItemId } from "../item/domain.ts";
import { digest, err, ok } from "../shared/domain.ts";
import type { Digest, Result } from "../shared/domain.ts";

// The capture link, the uploaded video and the draft all expire together.
export const captureLifetimeMs = 30 * 60_000;
// A URL that lets the user's AI read the original video.
export const videoAccessLifetimeMs = 10 * 60_000;

export type Draft = InferOutput<typeof registerItem>;

// awaiting_video: the link was issued and nothing is uploaded yet.
// uploaded: the user confirmed a recording; the AI has not read it.
// viewed: the AI fetched the video, so it may propose a draft.
// reviewed: a draft is stored; only its latest approval can register the item.
// The video's ID becomes the item's ID when the item is registered.
export const capture = variant("stage", [
  object({ stage: literal("awaiting_video") }),
  object({ stage: picklist(["uploaded", "viewed"]), videoId: itemId }),
  object({ stage: literal("reviewed"), videoId: itemId, draft: registerItem, approval: digest }),
]);
export type Capture = InferOutput<typeof capture>;

// Proof that the user approved the latest draft of a capture. Registering an item
// with it must consume the capture, so one approval creates one item.
export type CaptureGate = { capture: Digest; approval: Digest };

// null stands for a capture that is unknown, expired or issued to another key.
export function acceptVideo(
  current: Capture | null,
): Result<null, "capture_unavailable" | "video_already_uploaded"> {
  if (!current) {
    return err("capture_unavailable");
  }
  return current.stage === "awaiting_video" ? ok(null) : err("video_already_uploaded");
}

export function uploadedVideo(
  current: Capture | null,
): Result<ItemId, "capture_unavailable" | "video_missing"> {
  if (!current) {
    return err("capture_unavailable");
  }
  return current.stage === "awaiting_video" ? err("video_missing") : ok(current.videoId);
}

// A draft may only describe a video its author has read. Conditions given in the
// chat start unpublished: showing an item to other users needs explicit consent.
export function reviewDraft(
  current: Capture | null,
  input: Draft,
): Result<
  Draft,
  | "capture_unavailable"
  | "video_missing"
  | "video_not_viewed"
  | "publish_requires_conditions"
  | "invalid_tags"
  | "invalid_criteria"
> {
  if (!current) {
    return err("capture_unavailable");
  }
  if (current.stage === "awaiting_video") {
    return err("video_missing");
  }
  if (current.stage === "uploaded") {
    return err("video_not_viewed");
  }
  // Check the normalized limits now, not after the user has agreed to the draft.
  const tags = toTags(input.videoAnalysis.tags);
  if (!tags.ok) {
    return tags;
  }
  if (!input.alternatives) {
    return input.searchable === undefined ? ok(input) : err("publish_requires_conditions");
  }
  const wanted = toCriteria(input.alternatives);
  return wanted.ok ? ok({ ...input, searchable: input.searchable ?? false }) : wanted;
}

// A newer review replaces the approval, so consent to an older draft registers nothing.
export function approvedDraft(
  current: Capture | null,
  approval: Digest,
): Result<{ videoId: ItemId; draft: Draft }, "stale_confirmation"> {
  return current?.stage === "reviewed" && current.approval === approval
    ? ok({ videoId: current.videoId, draft: current.draft })
    : err("stale_confirmation");
}
