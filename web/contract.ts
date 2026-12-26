import { array, boolean, nullable, number, object, picklist, string } from "valibot";
import type { InferOutput } from "valibot";

const item = object({
  id: string(),
  title: nullable(string()),
  description: nullable(string()),
  photo: nullable(string()),
  video: nullable(string()),
});
const taggedItem = object({ ...item.entries, tags: array(string()) });

const offer = object({
  id: string(),
  status: picklist(["pending", "accepted", "declined", "cancelled"]),
  decision: nullable(picklist(["approve", "decline"])),
  size: number(),
  approvals: number(),
  give: item,
  receive: taggedItem,
});
export const matchesData = object({
  offers: array(offer),
  stock: picklist(["ready", "unpublished", "none"]),
});

const dealt = object({ ...taggedItem.entries, wantsYours: boolean() });
const liked = object({
  ...dealt.entries,
  match: nullable(object({ proposalId: string(), answered: boolean() })),
  ended: boolean(),
});
export const deck = object({
  cards: array(dealt),
  hasMore: boolean(),
  hasPassed: boolean(),
  likes: array(liked),
});
export const swipeData = object({
  offers: array(taggedItem),
  unpublished: number(),
  unanswered: number(),
  offerId: nullable(string()),
  deck: nullable(deck),
});

export type Item = InferOutput<typeof item>;
export type Offer = InferOutput<typeof offer>;
export type MatchesData = InferOutput<typeof matchesData>;
export type DealtCard = InferOutput<typeof dealt>;
export type LikedCard = InferOutput<typeof liked>;
export type Deck = InferOutput<typeof deck>;
export type SwipeData = InferOutput<typeof swipeData>;

export type ScreenSource = {
  matches: () => Promise<MatchesData>;
  swipe: (itemId: string | undefined) => Promise<SwipeData>;
};
