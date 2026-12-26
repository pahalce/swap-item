import type { InferOutput } from "valibot";
import {
  array,
  boolean,
  brand,
  maxLength,
  minLength,
  nullable,
  object,
  optional,
  picklist,
  pipe,
  regex,
  safeParse,
  strictObject,
  string,
  uuid,
} from "valibot";
import { err, ok } from "../shared/domain.ts";
import type { Result } from "../shared/domain.ts";

export const maxActiveItems = 20;

export const itemId = pipe(string(), minLength(1), brand("ItemId"));
export const itemIdInput = pipe(string(), uuid(), brand("ItemId"));
export type ItemId = InferOutput<typeof itemId>;

export const text = (max: number) => pipe(string(), minLength(1), maxLength(max), regex(/\S/));
export const tagsInput = pipe(array(text(64)), minLength(1), maxLength(20));
export const tags = pipe(tagsInput, brand("Tags"));
export type Tags = InferOutput<typeof tags>;

export const registerItem = strictObject({
  videoAnalysis: strictObject({
    title: pipe(string(), maxLength(120), regex(/^[^\r\n]*\S[^\r\n]*$/)),
    description: text(1000),
    tags: tagsInput,
  }),
  preference: optional(text(500)),
  searchable: optional(boolean()),
});
export const setVisibility = strictObject({ itemId: itemIdInput, searchable: boolean() });
export const removeItem = strictObject({ itemId: itemIdInput });

const view = {
  id: itemId,
  title: nullable(string()),
  description: nullable(string()),
  photo: nullable(string()),
  video: nullable(string()),
};
export const itemView = object(view);
export const inventoryItem = object({
  ...view,
  preference: nullable(text(500)),
  tags,
  status: picklist(["private", "listed", "exchanged"]),
});
export type Item = InferOutput<typeof inventoryItem>;
export const canOffer = (item: Item) => item.status === "listed";

export function normalize(values: ReadonlyArray<string>) {
  return [...new Set(values.map((value) => value.normalize("NFKC").trim().toLowerCase()))].sort();
}

export function toTags(values: ReadonlyArray<string>): Result<Tags, "invalid_tags"> {
  const parsed = safeParse(tags, normalize(values));
  return parsed.success ? ok(parsed.output) : err("invalid_tags");
}

export function searchText(description: string | null, values: Tags, title: string | null) {
  return [title, description, ...values].filter(Boolean).join(" ").normalize("NFKC").toLowerCase();
}

export function draftItem(
  { videoAnalysis, preference, searchable }: InferOutput<typeof registerItem>,
  source: { id: ItemId; video: string; photo: string | null },
): Result<Item, "invalid_tags"> {
  const normalized = toTags(videoAnalysis.tags);
  if (!normalized.ok) {
    return normalized;
  }
  return ok({
    id: source.id,
    title: videoAnalysis.title.trim(),
    description: videoAnalysis.description.trim(),
    preference: preference?.trim() ?? null,
    photo: source.photo,
    video: source.video,
    tags: normalized.value,
    status: searchable ? "listed" : "private",
  });
}
