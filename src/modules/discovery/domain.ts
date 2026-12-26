import {
  array,
  integer,
  literal,
  maxLength,
  maxValue,
  minLength,
  minValue,
  nullable,
  number,
  object,
  optional,
  picklist,
  pipe,
  strictObject,
  transform,
  variant,
} from "valibot";
import type { InferOutput } from "valibot";
import {
  itemId,
  itemIdInput,
  itemView,
  listing,
  normalize,
  setConditions,
  tags,
  tagsInput,
  text,
} from "../item/domain.ts";
import type { Criteria } from "../item/domain.ts";
import { proposalId } from "../exchange/domain.ts";
import { match } from "../matching/domain.ts";
import type { Recommender, Signals } from "../recommendation/domain.ts";

const pageSize = optional(pipe(number(), integer(), minValue(1), maxValue(20)));
export const searchInput = strictObject({
  query: optional(text(200)),
  keywords: optional(pipe(array(text(64)), minLength(1), maxLength(10))),
  tags: optional(tagsInput),
  limit: pageSize,
  offset: optional(pipe(number(), integer(), minValue(0), maxValue(1_000_000))),
});
const excludeItemIds = optional(pipe(array(itemIdInput), maxLength(200)));
export const interestInput = strictObject({ itemId: itemIdInput, targetId: itemIdInput });
export const browseInput = strictObject({
  sort: optional(picklist(["newest", "random"])),
  limit: pageSize,
  excludeItemIds,
});
export const candidatesInput = strictObject({
  itemId: itemIdInput,
  limit: pageSize,
  excludeItemIds,
});
export const simulationInput = strictObject({
  itemId: itemIdInput,
  alternatives: setConditions.entries.alternatives,
});
const summary = {
  title: itemView.entries.title,
  description: itemView.entries.description,
  tags,
};
export const resultItem = object({ id: itemId, ...summary });
export const interest = object({ itemId, targetId: itemId, ...summary });
export type InterestInput = InferOutput<typeof interestInput>;

// Swiping: `like` adds the target as an exchange candidate for the user's item,
// `pass` keeps it out of every deck of this user until they ask to see it again.
export const deckInput = strictObject({ itemId: itemIdInput });
export const swipeInput = strictObject({
  itemId: itemIdInput,
  targetId: itemIdInput,
  decision: picklist(["like", "pass"]),
});
export const card = object({ ...itemView.entries, tags });
export type Card = InferOutput<typeof card>;
export const liked = object({
  ...card.entries,
  proposalId: nullable(proposalId),
  ended: pipe(
    number(),
    transform((count) => count > 0),
  ),
});

const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
// Words dropped from a query before matching: search data, not text shown to anyone.
/* oxlint-disable review/no-user-text */
const stopWords = new Set([
  "を",
  "に",
  "で",
  "と",
  "な",
  "が",
  "の",
  "は",
  "も",
  "向け",
  "使える",
  "探し",
  "探す",
  "欲しい",
  "たい",
  "です",
  "ます",
  "もの",
  "ください",
  "て",
  "いる",
  "用",
  "する",
]);
/* oxlint-enable review/no-user-text */
export function searchTerms({
  query,
  keywords,
  tags,
  limit,
  offset,
}: InferOutput<typeof searchInput>) {
  const words = query
    ? Array.from(segmenter.segment(query.normalize("NFKC")))
        .filter((part) => part.isWordLike && !stopWords.has(part.segment))
        .map((part) => part.segment)
        .slice(0, 20)
    : [];
  return {
    terms: normalize([...words, ...(keywords ?? [])]),
    tags: normalize(tags ?? []),
    limit: limit ?? 10,
    offset: offset ?? 0,
  };
}

// An empty result is ambiguous to the searcher: nothing is published at all, or
// the wording does not match. Name which, and what about the query may be the cause.
export function emptySearch(query: ReturnType<typeof searchTerms>, listingsExist: boolean) {
  if (!listingsExist) {
    return { cause: "no_listings" } as const;
  }
  return {
    cause: "no_match",
    asciiTerms: query.terms.some((term) => /^[\u0020-\u007e]+$/u.test(term)),
    requiredTags: query.tags.length > 0,
  } as const;
}

export function browseTerms({ sort, limit, excludeItemIds }: InferOutput<typeof browseInput>) {
  return { sort: sort ?? "newest", limit: limit ?? 10, exclude: excludeItemIds ?? [] };
}

const node = {
  id: listing.entries.id,
  owner: listing.entries.owner,
  tags: listing.entries.tags,
  interests: listing.entries.interests,
};
// The user's own unexchanged item. A draft has no conditions of its own yet.
export const mine = variant("status", [
  object({ ...node, status: literal("draft") }),
  object({ ...node, status: picklist(["private", "listed"]), criteria: listing.entries.criteria }),
]);
export type Mine = InferOutput<typeof mine>;
export const candidate = object({
  ...node,
  ...summary,
  status: picklist(["private", "listed"]),
  criteria: listing.entries.criteria,
});
export type Candidate = InferOutput<typeof candidate>;

const deckSize = 20;

function relate(
  mine: Mine,
  item: Pick<Candidate, "id" | "tags">,
  listing: Candidate | undefined,
): Signals {
  const picked = listing?.interests?.some(({ target }) => target === mine.id);
  const criteria = mine.status === "draft" ? [] : mine.criteria;
  return {
    theyWant: picked ? "picked" : listing && match(listing, mine) ? "conditions" : null,
    youWant: match({ criteria }, item) !== null,
  };
}

const listingsWanting = (mine: Mine, listings: ReadonlyArray<Candidate>) =>
  listings.flatMap((item) => {
    const signals = relate(mine, item, item);
    return item.status === "listed" && signals.theyWant ? [{ item, ...signals }] : [];
  });

export function simulateMatching(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  criteria: Criteria,
) {
  const current = {
    criteria: mine.status === "draft" ? [] : mine.criteria,
    interests: mine.interests,
  };
  const proposed = { ...current, criteria };
  const compared = listingsWanting(mine, listings).map(({ item }) => ({
    before: match(current, item) !== null,
    after: match(proposed, item) !== null,
  }));
  return {
    current: compared.filter(({ before }) => before).length,
    simulated: compared.filter(({ after }) => after).length,
    added: compared.filter(({ before, after }) => !before && after).length,
    removed: compared.filter(({ before, after }) => before && !after).length,
  };
}

export function exchangeCandidates(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  recommend: Recommender,
  { limit, excludeItemIds }: Omit<InferOutput<typeof candidatesInput>, "itemId">,
) {
  const excluded = new Set(excludeItemIds);
  const wanting = listingsWanting(mine, listings).filter(({ item }) => !excluded.has(item.id));
  const ranked = recommend(wanting).map(({ item, youWant }) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: item.tags,
    match: {
      matchesYourConditions:
        youWant || (mine.interests?.some(({ target }) => target === item.id) ?? false),
    },
  }));
  const size = limit ?? 10;
  return {
    item: { id: mine.id, status: mine.status },
    candidates: ranked.slice(0, size),
    hasMore: ranked.length > size,
  };
}

function relateCards<T extends Card>(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  cards: ReadonlyArray<T>,
) {
  const byId = new Map(listings.map((item) => [item.id, item]));
  return cards.map((card) => ({ card, ...relate(mine, card, byId.get(card.id)) }));
}
const describeCard = <T extends Card>({ card, theyWant, youWant }: Signals & { card: T }) => ({
  ...card,
  wantsYours: theyWant !== null,
  wanted: youWant,
});

export function describeCards<T extends Card>(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  cards: ReadonlyArray<T>,
) {
  return relateCards(mine, listings, cards).map((related) => describeCard(related));
}

export function dealDeck(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  cards: ReadonlyArray<Card>,
  recommend: Recommender,
) {
  const ranked = recommend(relateCards(mine, listings, cards));
  return {
    cards: ranked.slice(0, deckSize).map(describeCard),
    hasMore: ranked.length > deckSize,
  };
}
