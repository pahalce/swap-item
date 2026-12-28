import {
  array,
  integer,
  maxLength,
  maxValue,
  minLength,
  minValue,
  nullable,
  number,
  object,
  optional,
  parseJson,
  picklist,
  pipe,
  strictObject,
  string,
} from "valibot";
import type { InferOutput } from "valibot";
import { itemId, itemIdInput, itemView, normalize, tags, tagsInput, text } from "../item/domain.ts";
import { proposalId } from "../exchange/domain.ts";
import type { ProposalId } from "../exchange/domain.ts";
import { some } from "../shared/domain.ts";
import { stopWords } from "./stop-words.ts";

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
const summary = {
  title: itemView.entries.title,
  description: itemView.entries.description,
  tags,
};
export const resultItem = object({ id: itemId, ...summary });
export const interest = object({ itemId, targetId: itemId, ...summary });
export type Interest = InferOutput<typeof interest>;
export type InterestInput = InferOutput<typeof interestInput>;

export const deckInput = strictObject({ itemId: itemIdInput });
export const swipeInput = strictObject({
  itemId: itemIdInput,
  targetId: itemIdInput,
  decision: picklist(["like", "pass"]),
});
export const card = object({ ...itemView.entries, tags, wantsYours: some });
export type Card = InferOutput<typeof card>;
const openMatch = nullable(pipe(string(), parseJson(), object({ proposalId, answered: some })));
export const liked = object({
  ...itemView.entries,
  match: openMatch,
  ended: some,
});

export const pair = object({
  ...itemView.entries,
  match: openMatch,
  declined: some,
  liked: some,
  wantsYours: some,
});
type Pair = InferOutput<typeof pair>;
export const viewpoint = object({
  mine: some,
  exchange: nullable(proposalId),
  unpublished: some,
});

type Standing =
  | { stage: "matched"; proposalId: ProposalId; answered: boolean }
  | { stage: "liked" }
  | { stage: "open"; wantsYours: boolean }
  | { stage: "declined" };
type Offer = InferOutput<typeof itemView> & { standing: Standing };
export type Relation =
  | { kind: "mine" }
  | { kind: "exchanged"; proposalId: ProposalId }
  | { kind: "nothing_to_give"; unpublished: boolean }
  | { kind: "dealable"; offers: [Offer, ...Array<Offer>] };

function standingOf({
  match,
  declined,
  liked,
  wantsYours,
}: Omit<Pair, keyof typeof itemView.entries>): Standing {
  if (match) {
    return { stage: "matched", ...match };
  }
  if (declined) {
    return { stage: "declined" };
  }
  return liked ? { stage: "liked" } : { stage: "open", wantsYours };
}

function lateness({ standing }: { standing: Standing }) {
  switch (standing.stage) {
    case "matched":
      return standing.answered ? 1 : 0;
    case "liked":
      return 2;
    case "open":
      return standing.wantsYours ? 3 : 4;
    case "declined":
      return 5;
  }
}

export function relationFrom(
  { mine, exchange, unpublished }: InferOutput<typeof viewpoint>,
  pairs: ReadonlyArray<Pair>,
): Relation {
  if (mine) {
    return { kind: "mine" };
  }
  if (exchange) {
    return { kind: "exchanged", proposalId: exchange };
  }
  const [first, ...others] = pairs
    .map(({ match, declined, liked, wantsYours, ...item }) => ({
      ...item,
      standing: standingOf({ match, declined, liked, wantsYours }),
    }))
    .toSorted((a, b) => lateness(a) - lateness(b));
  return first
    ? { kind: "dealable", offers: [first, ...others] }
    : { kind: "nothing_to_give", unpublished };
}

const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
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

export const deckSize = 20;

export function candidateTerms({ limit, excludeItemIds }: InferOutput<typeof candidatesInput>) {
  return { limit: limit ?? 10, exclude: excludeItemIds ?? [] };
}
