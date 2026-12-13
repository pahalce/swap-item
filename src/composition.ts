import type { InferOutput } from "valibot";
import { readCapture, storeCapture, expireCaptures } from "./adapters/outbound/d1/captures.ts";
import type { prepareItem, registerItem } from "./modules/item/domain.ts";
import { d1Discovery } from "./adapters/outbound/d1/discovery.ts";
import { discoveryActions } from "./modules/discovery/application.ts";
import { createDb } from "./adapters/outbound/d1/client.ts";
import { browseItems, d1Items, canViewPhoto } from "./adapters/outbound/d1/items.ts";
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
        register: (id: string, input: InferOutput<typeof registerItem>) =>
          itemActions(d1Items(db), () => id, owner, Date.now).register(input),
        canViewPhoto: (id: string, photo: string) => canViewPhoto(db, owner, id, photo),
        report: () => latestReport(db, owner),
        mine: () => d1Items(db).inventory(owner),
        browse: (query: string, offset: number, limit: number) =>
          browseItems(db, query, offset, limit),
      };
    },
    async capture(token: string) {
      const digest = await hash(token);
      const pending = await readCapture(db, digest, Date.now());
      if (!pending) {
        return null;
      }
      return {
        draft: pending.draft,
        register: (id: string, input: InferOutput<typeof registerItem>) =>
          itemActions(d1Items(db, digest), () => id, pending.owner, Date.now).register(input),
      };
    },
    async authenticate(key: string) {
      const invitation = await hash(key);
      const owner = await lookupOwner(db, invitation);
      if (!owner) {
        return null;
      }
      return {
        report: () => latestReport(db, owner),
        async prepare(input: InferOutput<typeof prepareItem>) {
          const token = generateKey();
          const expiresAt = Date.now() + 30 * 60_000;
          await storeCapture(db, await hash(token), invitation, input, expiresAt);
          return { token, expiresAt };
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
      await expireCaptures(db, Date.now());
    },
  };
}
