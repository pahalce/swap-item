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
  transform,
} from "valibot";
import type { InferOutput } from "valibot";
import { itemId, itemIdInput, itemView, normalize, tags, tagsInput, text } from "../item/domain.ts";
import { proposalId } from "../exchange/domain.ts";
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
const some = pipe(
  number(),
  transform((count) => count > 0),
);
export const card = object({ ...itemView.entries, tags, wantsYours: some });
export type Card = InferOutput<typeof card>;
export const liked = object({
  ...itemView.entries,
  match: nullable(pipe(string(), parseJson(), object({ proposalId, answered: some }))),
  ended: some,
});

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
