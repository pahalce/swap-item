import {
  array,
  boolean,
  integer,
  literal,
  maxLength,
  maxValue,
  minLength,
  minValue,
  number,
  object,
  optional,
  picklist,
  pipe,
  strictObject,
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
import type { Criteria, ItemId } from "../item/domain.ts";
import { match, maxSize } from "../matching/domain.ts";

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
  includeMultiParty: optional(boolean()),
  limit: pageSize,
  excludeItemIds,
});
export const simulationInput = strictObject({
  itemId: itemIdInput,
  alternatives: setConditions.entries.alternatives,
  includeMultiParty: candidatesInput.entries.includeMultiParty,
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

// Walk the "wants" graph backwards from the user's item. Reaching listing X in
// k steps means a chain of k-1 other owners ends with someone who wants the
// user's item, so receiving X would close a cycle of k participants. Each item
// keeps its first (shortest) chain, so a found cycle is real but not every
// cycle is found. Conditions of other users are never returned.
function participantsByItem(mine: Mine, listings: ReadonlyArray<Candidate>, largest: number) {
  const reached = new Map<ItemId, number>();
  let frontier: Array<{ item: Pick<Candidate, "id" | "tags">; owners: Array<Candidate["owner"]> }> =
    [{ item: mine, owners: [mine.owner] }];
  for (let participants = 2; participants <= largest && frontier.length; participants++) {
    const next: typeof frontier = [];
    for (const { item, owners } of frontier) {
      for (const other of listings) {
        if (reached.has(other.id) || owners.includes(other.owner) || !match(other, item)) {
          continue;
        }
        reached.set(other.id, participants);
        next.push({ item: other, owners: [...owners, other.owner] });
      }
    }
    frontier = next;
  }
  return reached;
}

function reachableItems(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  includeMultiParty?: boolean,
) {
  const reached = participantsByItem(mine, listings, includeMultiParty === false ? 2 : maxSize);
  return listings.flatMap((item) => {
    const participants = reached.get(item.id);
    return participants && item.status === "listed" ? [{ item, participants }] : [];
  });
}

function preferences(mine: Mine) {
  return {
    criteria: mine.status === "draft" ? [] : mine.criteria,
    interests: mine.interests,
  };
}

export function simulateMatching(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  criteria: Criteria,
  includeMultiParty?: boolean,
) {
  const current = preferences(mine);
  const proposed = { ...current, criteria };
  const counts = { current: 0, simulated: 0, added: 0, removed: 0 };
  for (const { item } of reachableItems(mine, listings, includeMultiParty)) {
    const before = match(current, item) !== null;
    const after = match(proposed, item) !== null;
    if (before) {
      counts.current++;
    }
    if (after) {
      counts.simulated++;
    }
    if (!before && after) {
      counts.added++;
    }
    if (before && !after) {
      counts.removed++;
    }
  }
  return counts;
}

export function exchangeCandidates(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  { includeMultiParty, limit, excludeItemIds }: Omit<InferOutput<typeof candidatesInput>, "itemId">,
) {
  const excluded = new Set(excludeItemIds);
  const wanted = preferences(mine);
  const ranked = reachableItems(mine, listings, includeMultiParty)
    .filter(({ item }) => !excluded.has(item.id))
    .map(
      ({ item, participants }) =>
        ({
          id: item.id,
          title: item.title,
          description: item.description,
          tags: item.tags,
          match: {
            type: participants === 2 ? "direct" : "multi_party",
            participants,
            wantsYourItem: participants === 2,
            matchesYourConditions: match(wanted, item) !== null,
          },
        }) as const,
    )
    .sort(
      (a, b) =>
        a.match.participants - b.match.participants ||
        Number(b.match.matchesYourConditions) - Number(a.match.matchesYourConditions) ||
        (a.id < b.id ? -1 : 1),
    );
  const size = limit ?? 10;
  return {
    item: { id: mine.id, status: mine.status },
    candidates: ranked.slice(0, size),
    hasMore: ranked.length > size,
  };
}

// What each card means for the user's item: how many people an exchange would take if
// one is already within reach, and whether the item is what the user asked for.
export function describeCards(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  cards: ReadonlyArray<Card>,
) {
  const reached = participantsByItem(mine, listings, maxSize);
  const criteria = mine.status === "draft" ? [] : mine.criteria;
  return cards.map((item) => ({
    ...item,
    participants: reached.get(item.id) ?? null,
    wanted: match({ criteria }, item) !== null,
  }));
}

const rank = (item: { participants: number | null }) => item.participants ?? maxSize + 1;

// Show the items that could close an exchange first, fewest participants first, then
// those the user asked for. `cards` keep their given order otherwise.
export function dealDeck(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  cards: ReadonlyArray<Card>,
) {
  const ordered = describeCards(mine, listings, cards).sort(
    (a, b) => rank(a) - rank(b) || Number(b.wanted) - Number(a.wanted),
  );
  return { cards: ordered.slice(0, deckSize), hasMore: ordered.length > deckSize };
}

// Once the user wants the target, an exchange is possible if the target's owner
// is already connected to the user's item. Null means nobody is, for now.
export function matchOf(mine: Mine, listings: ReadonlyArray<Candidate>, target: ItemId) {
  const participants = participantsByItem(mine, listings, maxSize).get(target);
  return participants ? { participants } : null;
}
