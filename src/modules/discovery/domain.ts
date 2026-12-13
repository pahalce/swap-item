import {
  array,
  integer,
  maxLength,
  maxValue,
  minLength,
  minValue,
  number,
  object,
  optional,
  pipe,
  regex,
  strictObject,
  string,
  uuid,
} from "valibot";
import type { InferOutput } from "valibot";
import { listing, itemView, normalize } from "../item/domain.ts";

const text = (size: number) => pipe(string(), minLength(1), maxLength(size), regex(/\S/));
export const searchInput = strictObject({
  query: optional(text(200)),
  keywords: optional(pipe(array(text(64)), minLength(1), maxLength(10))),
  tags: optional(listing.entries.tags),
  limit: optional(pipe(number(), integer(), minValue(1), maxValue(20))),
  offset: optional(pipe(number(), integer(), minValue(0), maxValue(1_000_000))),
});
const id = pipe(string(), uuid());
export const interestInput = strictObject({ itemId: id, targetId: id });
export const resultItem = object({
  id: string(),
  description: itemView.entries.description,
  tags: listing.entries.tags,
});
export const interest = object({
  itemId: string(),
  targetId: string(),
  description: itemView.entries.description,
  tags: listing.entries.tags,
});
export type InterestInput = InferOutput<typeof interestInput>;

const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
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
