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

// IDs restored from the store are trusted as they are; IDs from a client must be UUIDs.
export const itemId = pipe(string(), minLength(1), brand("ItemId"));
export const itemIdInput = pipe(string(), uuid(), brand("ItemId"));
export type ItemId = InferOutput<typeof itemId>;

const text = (max: number) => pipe(string(), minLength(1), maxLength(max), regex(/\S/));
// What a client sends. Matching compares normalized values only, so these become
// Tags and Criteria through toTags and toCriteria before they are stored or compared.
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
// draft: no conditions yet, so neither matched nor shown to others.
// private: matched automatically, hidden from other users' search.
// listed: matched automatically and shown in search.
// exchanged: given away in an accepted proposal.
export const inventoryItem = variant("status", [
  object({ ...owned, status: literal("draft") }),
  object({ ...owned, status: picklist(["private", "listed"]), criteria }),
  object({ ...owned, status: literal("exchanged"), criteria: nullable(criteria) }),
]);
export type Item = InferOutput<typeof inventoryItem>;
// Matching needs conditions, so only these can be offered for a candidate.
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

// Normalizing can break a limit the raw input met (NFKC may lengthen a tag).
function toTags(values: ReadonlyArray<string>): Result<Tags, "invalid_tags"> {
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
  return [title, description ?? "", ...values]
    .filter(Boolean)
    .join(" ")
    .normalize("NFKC")
    .toLowerCase();
}

// Decide what a registration creates. Conditions publish the item unless the
// user opts out; publishing without conditions is not a state an item can be in.
export function draftItem(
  { videoAnalysis, preference, alternatives, searchable }: InferOutput<typeof registerItem>,
  source: { id: ItemId; video: string },
): Result<ActiveItem, "publish_requires_conditions" | "invalid_tags" | "invalid_criteria"> {
  if (searchable !== undefined && !alternatives) {
    return err("publish_requires_conditions");
  }
  const normalized = toTags(videoAnalysis.tags);
  if (!normalized.ok) {
    return normalized;
  }
  const item = {
    id: source.id,
    title: videoAnalysis.title.trim(),
    description: videoAnalysis.description.trim(),
    preference: preference?.trim() ?? null,
    photo: null,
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
    status: searchable === false ? "private" : "listed",
    criteria: wanted.value,
  });
}

// Matching is exact on normalized tags, so an English or differently spelled tag
// silently never matches. Pick the alternatives no published item satisfies today.
export function unmatchedAlternatives(wanted: Criteria, offered: ReadonlyArray<boolean>) {
  return wanted.filter((_, i) => !offered[i]);
}
