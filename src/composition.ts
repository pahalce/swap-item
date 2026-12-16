import { identityStore } from "./adapters/outbound/d1/identity.ts";
import { parse } from "valibot";
import { d1Captures } from "./adapters/outbound/d1/captures.ts";
import { discardVideos, videoPath } from "./edge/video.ts";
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
import { captureActions } from "./modules/capture/application.ts";
import { itemActions } from "./modules/item/application.ts";
import { exchangeActions } from "./modules/exchange/application.ts";
import { proposalId } from "./modules/exchange/domain.ts";
import { createSearch } from "./modules/matching/application.ts";
import { digest, ownerId } from "./modules/shared/domain.ts";
import { photoStore } from "./edge/photos.ts";

export async function hash(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return parse(digest, new Uint8Array(bytes).toHex());
}

function generateKey() {
  return crypto.getRandomValues(new Uint8Array(32)).toHex();
}

export const sessionSeconds = 30 * 60;

// This file only wires adapters to use cases and fixes the authenticated owner.
// Rules, lifetimes and state checks belong to the modules.
export function services(binding: D1Database, photos?: R2Bucket) {
  const db = createDb(binding);
  const capture = captureActions(
    d1Captures(db),
    hash,
    generateKey,
    Date.now,
    photos ? (ids) => discardVideos(photos, ids) : undefined,
  );
  return {
    healthy: () => healthy(db),
    async login(key: string) {
      const token = generateKey();
      const now = Date.now();
      const started = await startSession(db, {
        key: await hash(key),
        session: await hash(token),
        now,
        expiresAt: now + sessionSeconds * 1000,
      });
      return started ? token : null;
    },
    async logout(token: string) {
      if (token.startsWith("g.")) {
        await identities(binding).endSession(token);
      } else {
        await endSession(db, await hash(token));
      }
    },
    async itemPages(token: string) {
      const owner = token.startsWith("g.")
        ? await identities(binding).sessionOwner(token)
        : await sessionOwner(db, await hash(token), Date.now());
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
    analysisVideo: (token: string) => capture.analysisVideo(token),
    captureUpload: (token: string) => capture.upload(token),
    async authenticate(key: string) {
      const connection = await hash(key);
      const owner = await lookupOwner(db, connection);
      if (!owner) {
        return null;
      }
      const items = itemActions(
        d1Items(db),
        owner,
        Date.now,
        photos ? (media) => photoStore(photos).discard(media) : undefined,
      );
      return {
        report: () => latestReport(db, owner),
        ...capture.forKey(connection, (draft, { id, gate }) =>
          items.register(draft, { id, video: videoPath(id), gate }),
        ),
        ...discoveryActions(d1Discovery(db), owner, () => crypto.randomUUID()),
        ...items,
        ...exchangeActions(d1Proposals(db), owner),
      };
    },
    onboarding: onboardingActions(
      d1Onboarding(db),
      hash,
      generateKey,
      () => parse(ownerId, crypto.randomUUID()),
      Date.now,
    ),
    async findExchanges() {
      await createSearch(
        d1Matching(db),
        async (signature) => parse(proposalId, await hash(signature)),
        Date.now,
      )();
      await publishReports(db, Date.now());
      await capture.cleanup();
    },
  };
}

export function identities(db: D1Database) {
  return identityStore(db, Date.now, () => crypto.randomUUID(), hash);
}
