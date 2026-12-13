import type { InferOutput } from "valibot";
import {
  array,
  boolean,
  maxLength,
  minLength,
  nullable,
  number,
  object,
  optional,
  pipe,
  regex,
  strictObject,
  string,
  url,
  uuid,
} from "valibot";

export const maxActiveItems = 20;

const text = (max: number) => pipe(string(), minLength(1), maxLength(max), regex(/\S/));
const tags = pipe(array(text(64)), minLength(1), maxLength(20));
const criteria = pipe(array(tags), minLength(1), maxLength(10));
const photo = pipe(string(), url(), regex(/^https:\/\//), maxLength(2048));
export const registerItem = strictObject({
  description: optional(text(1000)),
  photo: optional(photo),
  tags,
});
export const setConditions = strictObject({
  itemId: pipe(string(), uuid()),
  alternatives: criteria,
  searchable: optional(boolean()),
});
export const itemView = object({
  id: string(),
  description: nullable(string()),
  photo: nullable(string()),
});
export const inventoryItem = object({
  ...itemView.entries,
  tags,
  criteria: nullable(criteria),
  exchanged: boolean(),
  searchable: boolean(),
});
export const listing = object({
  id: string(),
  owner: string(),
  revision: number(),
  interests: optional(array(object({ target: string(), id: string() }))),
  tags,
  criteria,
});
export type Listing = InferOutput<typeof listing>;

export function normalize(values: Listing["tags"]) {
  return [...new Set(values.map((value) => value.normalize("NFKC").trim().toLowerCase()))].sort();
}

export function normalizeCriteria(alternatives: Listing["criteria"]) {
  const groups = new Map(
    alternatives.map(normalize).map((group) => [JSON.stringify(group), group]),
  );
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, group]) => group);
}
