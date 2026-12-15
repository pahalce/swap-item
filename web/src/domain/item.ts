import type { CatalogPage, Inventory } from "../../../src/adapters/inbound/web.ts";

// An item as other members see it: no owner, no wanted conditions.
export type CatalogItem = CatalogPage["items"][number];
// The viewer's own item, in any state, with its conditions and private memo.
export type OwnItem = Inventory["items"][number];
export type ItemStatus = OwnItem["status"];

// Items registered from a video have a title. Older ones only have a description or tags.
export function itemHeading(item: {
  title: string | null;
  description: string | null;
  tags: ReadonlyArray<string>;
}) {
  return item.title ?? item.description ?? item.tags.join("・");
}

// The description is shown under the heading only when the heading is not already it.
export function itemSummary(item: Pick<CatalogItem, "title" | "description">) {
  return item.title === null ? null : item.description;
}

export type ItemMedia =
  | { kind: "video"; src: string }
  | { kind: "photo"; src: string }
  | { kind: "none" };

export function itemMedia(item: Pick<CatalogItem, "video" | "photo">): ItemMedia {
  if (item.video !== null) {
    return { kind: "video", src: item.video };
  }
  return item.photo === null ? { kind: "none" } : { kind: "photo", src: item.photo };
}
