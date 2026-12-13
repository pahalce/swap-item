import type { InferOutput } from "valibot";
import type { inventoryItem, Listing } from "./domain.ts";

type Item = InferOutput<typeof inventoryItem>;
export type ItemRepository = {
  add: (
    item: Omit<Item, "exchanged" | "searchable"> & {
      owner: string;
      searchText: string | null;
      createdAt: number;
    },
  ) => Promise<boolean>;
  inventory: (owner: string) => Promise<Array<Item>>;
  // Changing criteria also invalidates pending proposals in the same transaction.
  setCriteria: (
    owner: string,
    id: string,
    criteria: Listing["criteria"],
    searchable?: boolean,
  ) => Promise<boolean>;
  // For each alternative, whether another owner's published, unexchanged item has all its tags.
  offered: (owner: string, criteria: Listing["criteria"]) => Promise<Array<boolean>>;
  // Deletes the owner's unexchanged item, every proposal it appears in and its interests,
  // atomically. Returns the removed item's media references, or null if nothing was removed.
  remove: (
    owner: string,
    id: string,
  ) => Promise<{ photo: string | null; video?: string | null } | null>;
};
