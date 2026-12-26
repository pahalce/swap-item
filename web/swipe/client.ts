import { array, boolean, nullable, number, object, parse, string } from "valibot";
import type { InferOutput } from "valibot";
import type { Decision } from "./motion.ts";

const card = object({
  id: string(),
  title: nullable(string()),
  description: nullable(string()),
  tags: array(string()),
  photo: nullable(string()),
  video: nullable(string()),
});
// What the card means for the item the user offers.
const dealt = object({ ...card.entries, wantsYours: boolean(), wanted: boolean() });
const liked = object({ ...dealt.entries, proposalId: nullable(string()), ended: boolean() });
const deck = object({
  cards: array(dealt),
  hasMore: boolean(),
  hasPassed: boolean(),
  likes: array(liked),
});
export const pageData = object({
  offers: array(card),
  // Items that cannot be offered yet because they have no conditions.
  drafts: number(),
  // Proposals that wait for this person's answer.
  unanswered: number(),
  offerId: nullable(string()),
  deck: nullable(deck),
});
const decided = object({ match: nullable(object({ proposalId: string() })) });
export type Card = InferOutput<typeof card>;
export type DealtCard = InferOutput<typeof dealt>;
export type LikedCard = InferOutput<typeof liked>;
export type Deck = InferOutput<typeof deck>;
export type PageData = InferOutput<typeof pageData>;
type Choice = { itemId: string; targetId: string; decision: Decision };

export const nameOf = (item: Card) => item.title ?? item.description ?? item.tags.join("・");

// What a failed request means for the person swiping.
export type Failure = "signed_out" | "no_offer" | "unavailable" | "offline";
export class RequestError extends Error {
  constructor(readonly failure: Failure) {
    super(failure);
  }
}

const timeoutMs = 10_000;
async function request(path: string, body?: object) {
  const response = await fetch(path, {
    signal: AbortSignal.timeout(timeoutMs),
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      // A choice made just before leaving the page still arrives.
      keepalive: true,
    }),
  }).catch(() => null);
  if (!response || response.status >= 500) {
    throw new RequestError("offline");
  }
  if (response.status === 401) {
    throw new RequestError("signed_out");
  }
  if (response.status === 404) {
    throw new RequestError("no_offer");
  }
  if (!response.ok) {
    throw new RequestError("unavailable");
  }
  return response;
}

export const httpClient = {
  async deck(itemId: string) {
    const response = await request("/items/swipe/deck?" + new URLSearchParams({ item: itemId }));
    return parse(deck, await response.json());
  },
  async decide(choice: Choice) {
    const response = await request("/items/swipe/decisions", choice);
    return parse(decided, await response.json()).match;
  },
  async undo(choice: Choice) {
    const response = await request("/items/swipe/undo", choice);
    return parse(decided, await response.json()).match;
  },
  async reset() {
    await request("/items/swipe/reset", {});
  },
};
export type Client = typeof httpClient;
