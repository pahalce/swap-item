import type { InferOutput } from "valibot";
import type { inventoryItem, Listing } from "./domain.ts";

type Item = InferOutput<typeof inventoryItem>;
export type ItemRepository = {
  add: (
    item: Omit<Item, "exchanged" | "searchable"> & {
      owner: string;
      photo: string;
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
};
