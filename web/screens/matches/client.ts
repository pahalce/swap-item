import { parse } from "valibot";
import { matchesData } from "../../contract.ts";
import { request } from "../../request.ts";
import type { MatchesClient } from "./store.ts";

const asJson = { headers: { Accept: "application/json" } };

export const matchesClient: MatchesClient = {
  async load() {
    return parse(matchesData, await (await request("/items/proposals.json")).json());
  },
  async answer(id, decision) {
    const response = await request(`/items/proposals/${id}/answer`, {
      ...asJson,
      method: "POST",
      body: new URLSearchParams({ decision }),
    });
    return parse(matchesData, await response.json());
  },
};
