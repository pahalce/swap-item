import { parse } from "valibot";
import { itemData } from "../../contract.ts";
import { request } from "../../request.ts";
import { swipeClient } from "../swipe/client.ts";

export async function loadItem(id: string) {
  const response = await request(`/items/${encodeURIComponent(id)}.json`);
  return parse(itemData, await response.json());
}

export const itemClient = {
  load: loadItem,
  like: (itemId: string, targetId: string) =>
    swipeClient.decide({ itemId, targetId, decision: "like" }),
};
export type ItemClient = typeof itemClient;
