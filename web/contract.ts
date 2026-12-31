import {
  array,
  boolean,
  literal,
  nullable,
  number,
  object,
  picklist,
  string,
  tupleWithRest,
  variant,
} from "valibot";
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
  ...item.entries,
  match: nullable(object({ proposalId: string(), answered: boolean() })),
  ended: boolean(),
});
export const deck = object({
  cards: array(dealt),
  hasMore: boolean(),
  hasPassed: boolean(),
  likes: array(liked),
  unansweredPairs: array(object({ itemId: string(), targetId: string() })),
});
export const swipeData = object({
  offers: array(item),
  unpublished: number(),
  offerId: nullable(string()),
  deck: nullable(deck),
});

const standing = variant("stage", [
  object({ stage: literal("matched"), proposalId: string(), answered: boolean() }),
  object({ stage: literal("liked") }),
  object({ stage: literal("open"), wantsYours: boolean() }),
  object({ stage: literal("declined") }),
]);
const ownOffer = object({ ...item.entries, standing });
const relation = variant("kind", [
  object({ kind: literal("mine") }),
  object({ kind: literal("exchanged"), proposalId: string() }),
  object({ kind: literal("nothing_to_give"), unpublished: boolean() }),
  object({ kind: literal("dealable"), offers: tupleWithRest([ownOffer], ownOffer) }),
]);
export const itemData = object({
  unanswered: number(),
  opened: nullable(object({ item: taggedItem, relation })),
});

export type Item = InferOutput<typeof item>;
export type Offer = InferOutput<typeof offer>;
export type MatchesData = InferOutput<typeof matchesData>;
export type DealtCard = InferOutput<typeof dealt>;
export type LikedCard = InferOutput<typeof liked>;
export type Deck = InferOutput<typeof deck>;
export type SwipeData = InferOutput<typeof swipeData>;
export type Standing = InferOutput<typeof standing>;
export type OwnOffer = InferOutput<typeof ownOffer>;
export type Relation = InferOutput<typeof relation>;
export type ItemData = InferOutput<typeof itemData>;

export type ScreenSource = {
  matches: () => Promise<MatchesData>;
  item: (id: string) => Promise<ItemData>;
  swipe: (itemId: string | undefined) => Promise<SwipeData>;
};
