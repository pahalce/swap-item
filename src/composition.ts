import type { InferOutput } from "valibot";
import type { registerItem } from "./modules/item/domain.ts";
import { captureStore } from "./adapters/outbound/d1/captures.ts";
import { videoPath } from "./edge/video.ts";
import { d1Discovery } from "./adapters/outbound/d1/discovery.ts";
import { discoveryActions } from "./modules/discovery/application.ts";
import { createDb } from "./adapters/outbound/d1/client.ts";
import { browseItems, d1Items, canViewPhoto, canViewVideo } from "./adapters/outbound/d1/items.ts";
import { latestReport, publishReports } from "./adapters/outbound/d1/reports.ts";
import { d1Matching } from "./adapters/outbound/d1/matching.ts";
import { d1Proposals } from "./adapters/outbound/d1/proposals.ts";
import {
  healthy,
  lookupOwner,
  startSession,
  sessionOwner,
  endSession,
} from "./adapters/outbound/d1/access.ts";
import { d1Onboarding } from "./adapters/outbound/d1/onboarding.ts";
import { onboardingActions } from "./modules/onboarding/application.ts";
import { itemActions } from "./modules/item/application.ts";
import { exchangeActions } from "./modules/exchange/application.ts";
import { createSearch } from "./modules/matching/application.ts";
import { photoStore } from "./edge/photos.ts";

async function hash(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(digest).toHex();
}

function generateKey() {
  return crypto.getRandomValues(new Uint8Array(32)).toHex();
}

export const sessionSeconds = 30 * 60;

export function services(binding: D1Database, photos?: R2Bucket) {
  const db = createDb(binding);
  const captures = captureStore(db);
  return {
    healthy: () => healthy(db),
    async login(key: string) {
      const token = generateKey();
      const now = Date.now();
      return (await startSession(
        db,
        await hash(key),
        await hash(token),
        now,
        now + sessionSeconds * 1000,
      ))
        ? token
        : null;
    },
    async logout(token: string) {
      await endSession(db, await hash(token));
    },
    async itemPages(token: string) {
      const owner = await sessionOwner(db, await hash(token), Date.now());
      if (!owner) {
        return null;
      }
      return {
        canViewVideo: (id: string) => canViewVideo(db, owner, id, videoPath(id)),
        canViewPhoto: (id: string, photo: string) => canViewPhoto(db, owner, id, photo),
        report: () => latestReport(db, owner),
        mine: () => d1Items(db).inventory(owner),
        browse: (query: string, offset: number, limit: number) =>
          browseItems(db, query, offset, limit),
      };
    },
    async analysisVideo(token: string) {
      const access = await hash(token);
      const row = await captures.resolve(access);
      return row ? { ...row, markRead: () => captures.markRead(access) } : null;
    },
    async capture(token: string) {
      const digest = await hash(token);
      const state = await captures.available(digest);
      if (!state) {
        return null;
      }
      return { uploaded: state.uploaded, attach: (id: string) => captures.attach(digest, id) };
    },
    async authenticate(key: string) {
      const invitation = await hash(key);
      const owner = await lookupOwner(db, invitation);
      if (!owner) {
        return null;
      }
      return {
        report: () => latestReport(db, owner),
        async prepare() {
          const token = generateKey(),
            captureId = await hash(token),
            expiresAt = Date.now() + 30 * 60_000;
          await captures.create(captureId, invitation, expiresAt);
          return { token, captureId, expiresAt };
        },
        async video(captureId: string) {
          const token = generateKey();
          return (await captures.grant(
            captureId,
            invitation,
            await hash(token),
            Date.now() + 10 * 60_000,
          ))
            ? token
            : null;
        },
        async review(captureId: string, draft: InferOutput<typeof registerItem>) {
          const confirmationId = generateKey();
          return (await captures.review(captureId, invitation, draft, await hash(confirmationId)))
            ? confirmationId
            : null;
        },
        async confirm(digest: string, confirmationId: string) {
          const approval = await hash(confirmationId);
          const stale = {
            error: "確認内容が古いか期限切れです。最新の登録案と本人の同意を確認してください。",
          };
          const row = await captures.approved(digest, invitation, approval);
          if (!row) {
            return stale;
          }
          const result = await itemActions(
            d1Items(db, { digest, approval }),
            () => row.id,
            owner,
            Date.now,
          ).register(row.draft, videoPath(row.id));
          // The capture-gated insert also fails when the draft changed or expired meanwhile.
          if ("error" in result && !(await captures.approved(digest, invitation, approval))) {
            return stale;
          }
          return result;
        },
        ...discoveryActions(d1Discovery(db), owner, () => crypto.randomUUID()),
        ...itemActions(
          d1Items(db),
          () => crypto.randomUUID(),
          owner,
          Date.now,
          photos ? (photo) => photoStore(photos).discard(photo) : undefined,
        ),
        ...exchangeActions(d1Proposals(db), owner),
      };
    },
    onboarding: onboardingActions(
      d1Onboarding(db),
      hash,
      generateKey,
      () => crypto.randomUUID(),
      Date.now,
    ),
    async findExchanges() {
      await createSearch(d1Matching(db), hash, Date.now)();
      await publishReports(db, Date.now());
      await captures.expire(photos);
    },
  };
}
