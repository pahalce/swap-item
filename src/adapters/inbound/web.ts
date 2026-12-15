// The JSON contract between the Worker and the single-page app in `web/`.
// The Worker builds these shapes and the app parses them with the same schemas,
// so a change on one side fails the other's type check.
import { array, boolean, nullable, number, object, picklist, string } from "valibot";
import type { InferOutput } from "valibot";
import { inventoryItem, itemView, tags } from "../../modules/item/domain.ts";

export const webPaths = {
  session: "/items/api/session",
  catalog: "/items/api/catalog",
  inventory: "/items/api/mine",
  report: "/items/api/report",
  login: "/items/api/login",
  logout: "/items/api/logout",
  watch: (id: string) => "/items/api/watch/" + encodeURIComponent(id),
  capture: (token: string) => "/capture/" + encodeURIComponent(token),
  captureState: (token: string) => "/capture/" + encodeURIComponent(token) + "/state",
};

// The capture page checks the size before sending; the Worker enforces it.
export const videoLimitBytes = 80_000_000;

export const sessionState = object({ signedIn: boolean() });
export type SessionState = InferOutput<typeof sessionState>;

export const loginInput = object({ key: string() });

const catalogItem = object({ ...itemView.entries, tags });
export const catalogPage = object({
  items: array(catalogItem),
  offset: number(),
  limit: number(),
  hasNext: boolean(),
});
export type CatalogPage = InferOutput<typeof catalogPage>;

export const inventory = object({ items: array(inventoryItem) });
export type Inventory = InferOutput<typeof inventory>;

export const reportState = object({
  report: nullable(
    object({
      checkedAt: number(),
      searching: number(),
      drafts: number(),
      unanswered: number(),
      waiting: number(),
      exchanged: number(),
    }),
  ),
});
export type ReportState = InferOutput<typeof reportState>;

export const watchState = object({ video: string() });
export type WatchState = InferOutput<typeof watchState>;

// ready: the link accepts one video. uploaded: it already has one.
// unavailable: expired, consumed or unknown.
export const captureState = object({ state: picklist(["ready", "uploaded", "unavailable"]) });
export type CaptureState = InferOutput<typeof captureState>;

// One more row than the page size is read to learn whether a next page exists.
export function toCatalogPage(
  rows: CatalogPage["items"],
  offset: number,
  limit: number,
): CatalogPage {
  return { items: rows.slice(0, limit), offset, limit, hasNext: rows.length > limit };
}
