import { parse } from "valibot";
import { d1Captures } from "./adapters/outbound/d1/captures.ts";
import { discardVideos, videoPath } from "./edge/video.ts";
import { d1Discovery } from "./adapters/outbound/d1/discovery.ts";
import { discoveryActions, swipeActions } from "./modules/discovery/application.ts";
import { createDb } from "./adapters/outbound/d1/client.ts";
import { browseItems, d1Items, canViewMedia } from "./adapters/outbound/d1/items.ts";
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
import type { OwnerId } from "./modules/shared/domain.ts";
import { accountActions } from "./modules/account/application.ts";
import { d1Accounts } from "./adapters/outbound/d1/accounts.ts";
import { d1OauthRecords } from "./adapters/outbound/d1/oauth.ts";
import { discardMedia } from "./edge/photos.ts";

async function hash(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return parse(digest, new Uint8Array(bytes).toHex());
}

function generateKey() {
  return crypto.getRandomValues(new Uint8Array(32)).toHex();
}

const newOwner = () => parse(ownerId, crypto.randomUUID());

export const sessionSeconds = 30 * 60;

// This file only wires adapters to use cases and fixes the authenticated owner.
// Rules, lifetimes and state checks belong to the modules.
export function services(binding: D1Database, photos?: Pick<R2Bucket, "delete">) {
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
    account: accountActions(d1Accounts(db), hash, generateKey, newOwner, Date.now),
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
      await endSession(db, await hash(token));
    },
    keySessionOwner: async (token: string) => sessionOwner(db, await hash(token), Date.now()),
    itemPages(owner: OwnerId) {
      return {
        canViewVideo: (id: string) => canViewMedia(db, owner, id, videoPath(id)),
        canViewPhoto: (id: string, photo: string) => canViewMedia(db, owner, id, photo),
        report: () => latestReport(db, owner),
        mine: () => d1Items(db).inventory(owner),
        proposals: exchangeActions(d1Proposals(db), owner),
        ...swipeActions(d1Discovery(db), owner, () => crypto.randomUUID(), Date.now),
        browse: (query: string, offset: number, limit: number) =>
          browseItems(db, query, offset, limit),
      };
    },
    analysisVideo: (token: string) => capture.analysisVideo(token),
    captureUpload: (token: string) => capture.upload(token),
    keyOwner: async (key: string) => lookupOwner(db, await hash(key)),
    oauthRecords: d1OauthRecords(db, Date.now),
    // What an AI may do for the person it is connected to.
    agent(owner: OwnerId) {
      const items = itemActions(
        d1Items(db),
        owner,
        Date.now,
        photos ? (media) => discardMedia(photos, media) : undefined,
      );
      return {
        report: () => latestReport(db, owner),
        ...capture.forOwner(owner, (draft, { id, gate }) =>
          items.register(draft, { id, video: videoPath(id), gate }),
        ),
        ...discoveryActions(d1Discovery(db), owner, () => crypto.randomUUID()),
        ...items,
        ...exchangeActions(d1Proposals(db), owner),
      };
    },
    onboarding: onboardingActions(d1Onboarding(db), hash, generateKey, newOwner, Date.now),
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
