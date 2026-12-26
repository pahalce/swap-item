import type { InferOutput } from "valibot";
import {
  array,
  boolean,
  brand,
  literal,
  maxLength,
  minLength,
  nullable,
  number,
  object,
  optional,
  picklist,
  pipe,
  regex,
  safeParse,
  strictObject,
  string,
  uuid,
  variant,
} from "valibot";
import { err, ok, ownerId } from "../shared/domain.ts";
import type { Result } from "../shared/domain.ts";

export const maxActiveItems = 20;

export const itemId = pipe(string(), minLength(1), brand("ItemId"));
export const itemIdInput = pipe(string(), uuid(), brand("ItemId"));
export type ItemId = InferOutput<typeof itemId>;

export const text = (max: number) => pipe(string(), minLength(1), maxLength(max), regex(/\S/));
export const tagsInput = pipe(array(text(64)), minLength(1), maxLength(20));
const criteriaInput = pipe(array(tagsInput), minLength(1), maxLength(10));
export const tags = pipe(tagsInput, brand("Tags"));
const criteria = pipe(array(tags), minLength(1), maxLength(10), brand("Criteria"));
export type Tags = InferOutput<typeof tags>;
export type Criteria = InferOutput<typeof criteria>;

export const registerItem = strictObject({
  videoAnalysis: strictObject({
    title: pipe(string(), maxLength(120), regex(/^[^\r\n]*\S[^\r\n]*$/)),
    description: text(1000),
    tags: tagsInput,
  }),
  preference: optional(text(500)),
  alternatives: optional(criteriaInput),
  searchable: optional(boolean()),
});
export const setConditions = strictObject({
  itemId: itemIdInput,
  alternatives: criteriaInput,
  searchable: optional(boolean()),
});
export const removeItem = strictObject({ itemId: itemIdInput });

const view = {
  id: itemId,
  title: nullable(string()),
  description: nullable(string()),
  photo: nullable(string()),
  video: nullable(string()),
};
export const itemView = object(view);
const owned = { ...view, preference: nullable(text(500)), tags };
export const inventoryItem = variant("status", [
  object({ ...owned, status: literal("draft") }),
  object({ ...owned, status: picklist(["private", "listed"]), criteria }),
  object({ ...owned, status: literal("exchanged"), criteria: nullable(criteria) }),
]);
export type Item = InferOutput<typeof inventoryItem>;
export const canOffer = (item: Item) => item.status === "private" || item.status === "listed";
export type ActiveItem = Exclude<Item, { status: "exchanged" }>;

export const listing = object({
  id: itemId,
  owner: ownerId,
  revision: number(),
  interests: optional(array(object({ target: itemId, id: string() }))),
  tags,
  criteria,
});
export type Listing = InferOutput<typeof listing>;

export function normalize(values: ReadonlyArray<string>) {
  return [...new Set(values.map((value) => value.normalize("NFKC").trim().toLowerCase()))].sort();
}

function normalizeCriteria(alternatives: ReadonlyArray<ReadonlyArray<string>>) {
  const groups = new Map(
    alternatives.map(normalize).map((group) => [JSON.stringify(group), group]),
  );
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, group]) => group);
}

export function toTags(values: ReadonlyArray<string>): Result<Tags, "invalid_tags"> {
  const parsed = safeParse(tags, normalize(values));
  return parsed.success ? ok(parsed.output) : err("invalid_tags");
}

export function toCriteria(
  alternatives: ReadonlyArray<ReadonlyArray<string>>,
): Result<Criteria, "invalid_criteria"> {
  const parsed = safeParse(criteria, normalizeCriteria(alternatives));
  return parsed.success ? ok(parsed.output) : err("invalid_criteria");
}

export function searchText(description: string | null, values: Tags, title: string | null) {
  return [title, description, ...values].filter(Boolean).join(" ").normalize("NFKC").toLowerCase();
}

export function draftItem(
  { videoAnalysis, preference, alternatives, searchable }: InferOutput<typeof registerItem>,
  source: { id: ItemId; video: string; photo: string | null },
): Result<ActiveItem, "invalid_tags" | "invalid_criteria"> {
  const normalized = toTags(videoAnalysis.tags);
  if (!normalized.ok) {
    return normalized;
  }
  const item = {
    id: source.id,
    title: videoAnalysis.title.trim(),
    description: videoAnalysis.description.trim(),
    preference: preference?.trim() ?? null,
    photo: source.photo,
    video: source.video,
    tags: normalized.value,
  };
  if (!alternatives) {
    return ok({ ...item, status: "draft" });
  }
  const wanted = toCriteria(alternatives);
  if (!wanted.ok) {
    return wanted;
  }
  return ok({
    ...item,
    status: searchable ? "listed" : "private",
    criteria: wanted.value,
  });
}

export function unmatchedAlternatives(wanted: Criteria, offered: ReadonlyArray<boolean>) {
  return wanted.filter((_, i) => !offered[i]);
}
