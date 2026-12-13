import { d1Discovery } from "./adapters/outbound/d1/discovery.ts";
import { discoveryActions } from "./modules/discovery/application.ts";
import { createDb } from "./adapters/outbound/d1/client.ts";
import { d1Items } from "./adapters/outbound/d1/items.ts";
import { d1Matching } from "./adapters/outbound/d1/matching.ts";
import { d1Proposals } from "./adapters/outbound/d1/proposals.ts";
import { healthy, lookupOwner } from "./adapters/outbound/d1/access.ts";
import { d1Onboarding } from "./adapters/outbound/d1/onboarding.ts";
import { onboardingActions } from "./modules/onboarding/application.ts";
import { itemActions } from "./modules/item/application.ts";
import { exchangeActions } from "./modules/exchange/application.ts";
import { createSearch } from "./modules/matching/application.ts";

async function hash(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(digest).toHex();
}

function generateKey() {
  return crypto.getRandomValues(new Uint8Array(32)).toHex();
}

export function services(binding: D1Database) {
  const db = createDb(binding);
  return {
    healthy: () => healthy(db),
    async authenticate(key: string) {
      const owner = await lookupOwner(db, await hash(key));
      if (!owner) {
        return null;
      }
      return {
        ...discoveryActions(d1Discovery(db), owner, () => crypto.randomUUID()),
        ...itemActions(d1Items(db), () => crypto.randomUUID(), owner, Date.now),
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
    findExchanges: createSearch(d1Matching(db), hash, Date.now),
  };
}
