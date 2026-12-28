import { parse } from "valibot";
import { itemId } from "../item/domain.ts";
import type { ItemDraft, ItemId, OwnerChoice } from "../item/domain.ts";
import { err, ok } from "../shared/domain.ts";
import type { Digest, OwnerId, Result } from "../shared/domain.ts";
import {
  acceptVideo,
  approvedDraft,
  captureLifetimeMs,
  reviewDraft,
  uploadedVideo,
  videoAccessLifetimeMs,
} from "./domain.ts";
import type { CaptureGate } from "./domain.ts";
import type { CaptureStore } from "./ports.ts";

export function captureActions(
  store: CaptureStore,
  hash: (text: string) => Promise<Digest>,
  generateKey: () => string,
  now: () => number,
  discardVideos: (ids: Array<ItemId>) => Promise<void>,
) {
  return {
    async upload(token: string) {
      const id = await hash(token);
      const accepted = acceptVideo(await store.findUnexpired(id, now()));
      return accepted.ok
        ? ok({
            attach: (video: { id: string; still: boolean }) =>
              store.attachFirstVideo({
                capture: id,
                videoId: parse(itemId, video.id),
                still: video.still,
                now: now(),
              }),
          })
        : accepted;
    },
    async analysisVideo(token: string) {
      const access = await hash(token);
      const id = await store.resolve(access, now());
      return id ? { id, markViewed: () => store.markViewed(access) } : null;
    },
    async cleanup() {
      await store.expire(now());
      const abandoned = await store.videosWithoutCapture(100);
      if (abandoned.length) {
        await discardVideos(abandoned.map((video) => video.videoId));
        await store.forgetDeletedVideos(abandoned.map((video) => video.capture));
      }
    },
    forOwner<T, E>(
      owner: OwnerId,
      register: (
        draft: ItemDraft,
        choice: OwnerChoice,
        source: { id: ItemId; still: boolean; gate: CaptureGate },
      ) => Promise<Result<T, E>>,
    ) {
      return {
        async prepare() {
          const token = generateKey();
          const captureId = await hash(token);
          const expiresAt = now() + captureLifetimeMs;
          await store.create({ id: captureId, owner, expiresAt });
          return { token, captureId, expiresAt };
        },
        async video(captureId: Digest) {
          const uploaded = uploadedVideo(await store.findUnexpired(captureId, now(), owner));
          if (!uploaded.ok) {
            return uploaded;
          }
          const token = generateKey();
          const granted = await store.replaceAccess({
            capture: captureId,
            owner,
            access: await hash(token),
            validUntil: now() + videoAccessLifetimeMs,
            now: now(),
          });
          return granted ? ok(token) : err("capture_unavailable");
        },
        async review(captureId: Digest, input: ItemDraft) {
          const draft = reviewDraft(await store.findUnexpired(captureId, now(), owner), input);
          if (!draft.ok) {
            return draft;
          }
          const confirmationId = generateKey();
          const saved = await store.saveViewedReview({
            capture: captureId,
            owner,
            draft: draft.value,
            approval: await hash(confirmationId),
            now: now(),
          });
          return saved ? ok({ confirmationId, draft: draft.value }) : err("capture_unavailable");
        },
        async confirm(captureId: Digest, confirmationId: string, choice: OwnerChoice) {
          const approval = await hash(confirmationId);
          const approved = approvedDraft(
            await store.findUnexpired(captureId, now(), owner),
            approval,
          );
          if (!approved.ok) {
            return approved;
          }
          return register(approved.value.draft, choice, {
            id: approved.value.videoId,
            still: approved.value.still,
            gate: { capture: captureId, approval },
          });
        },
      };
    },
  };
}
