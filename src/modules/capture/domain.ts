import type { InferOutput } from "valibot";
import { boolean, literal, object, picklist, variant } from "valibot";
import { itemId, registerItem, toTags } from "../item/domain.ts";
import type { ItemId } from "../item/domain.ts";
import { digest, err, ok } from "../shared/domain.ts";
import type { Digest, Result } from "../shared/domain.ts";

export const captureLifetimeMs = 30 * 60_000;
export const videoAccessLifetimeMs = 10 * 60_000;

export type Draft = InferOutput<typeof registerItem>;

const video = { videoId: itemId, still: boolean() };
export const capture = variant("stage", [
  object({ stage: literal("awaiting_video") }),
  object({ stage: picklist(["uploaded", "viewed"]), ...video }),
  object({ stage: literal("reviewed"), ...video, draft: registerItem, approval: digest }),
]);
export type Capture = InferOutput<typeof capture>;

export type CaptureGate = { capture: Digest; approval: Digest };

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

export function reviewDraft(
  current: Capture | null,
  input: Draft,
): Result<Draft, "capture_unavailable" | "video_missing" | "video_not_viewed" | "invalid_tags"> {
  if (!current) {
    return err("capture_unavailable");
  }
  if (current.stage === "awaiting_video") {
    return err("video_missing");
  }
  if (current.stage === "uploaded") {
    return err("video_not_viewed");
  }
  const tags = toTags(input.videoAnalysis.tags);
  return tags.ok ? ok({ ...input, searchable: input.searchable ?? false }) : tags;
}

export function approvedDraft(
  current: Capture | null,
  approval: Digest,
): Result<{ videoId: ItemId; still: boolean; draft: Draft }, "stale_confirmation"> {
  return current?.stage === "reviewed" && current.approval === approval
    ? ok({ videoId: current.videoId, still: current.still, draft: current.draft })
    : err("stale_confirmation");
}
