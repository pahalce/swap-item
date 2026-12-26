import { nullable, object, parse, string } from "valibot";
import { deck, swipeData } from "../../contract.ts";
import { request } from "../../request.ts";
import type { Decision } from "../../ui/motion.ts";

const decided = object({ match: nullable(object({ proposalId: string() })) });
type Choice = { itemId: string; targetId: string; decision: Decision };

const send = (path: string, body: object) =>
  request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  });

const queryFor = (item: string) => "?" + new URLSearchParams({ item });

export const swipeClient = {
  async deck(itemId: string) {
    const response = await request("/items/swipe/deck" + queryFor(itemId));
    return parse(deck, await response.json());
  },
  async decide(choice: Choice) {
    const response = await send("/items/swipe/decisions", choice);
    return parse(decided, await response.json()).match;
  },
  async undo(choice: Choice) {
    const response = await send("/items/swipe/undo", choice);
    return parse(decided, await response.json()).match;
  },
  async reset() {
    await send("/items/swipe/reset", {});
  },
};
export type SwipeClient = typeof swipeClient;

export async function loadSwipe(itemId: string | undefined) {
  const response = await request("/items/swipe.json" + (itemId ? queryFor(itemId) : ""));
  return parse(swipeData, await response.json());
}
