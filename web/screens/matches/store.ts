import type { MatchesData } from "../../contract.ts";
import { withoutGoingBack } from "./model.ts";
import type { Decision } from "./model.ts";

export type MatchesClient = {
  load: () => Promise<MatchesData>;
  answer: (id: string, decision: Decision) => Promise<MatchesData>;
};

export function createMatchesStore(client: MatchesClient) {
  let latest: MatchesData | null = null;
  let asked = 0;
  let newest = 0;
  const listeners = new Set<() => void>();

  function receive(data: MatchesData, order: number) {
    if (order < newest) {
      return;
    }
    newest = order;
    const next = withoutGoingBack(latest, data);
    if (JSON.stringify(next) !== JSON.stringify(latest)) {
      latest = next;
      listeners.forEach((changed) => changed());
    }
  }

  async function heldBack(request: Promise<MatchesData>) {
    const data = await request;
    return { data, show: () => receive(data, ++asked) };
  }

  return {
    latest: () => latest,
    subscribe(changed: () => void) {
      listeners.add(changed);
      return () => {
        listeners.delete(changed);
      };
    },
    adopt(data: MatchesData) {
      if (!latest) {
        latest = data;
      }
    },
    async load(stillWelcome = () => true) {
      const order = ++asked;
      const data = await client.load();
      if (stillWelcome()) {
        receive(data, order);
      }
      return latest ?? data;
    },
    peek: () => heldBack(client.load()),
    answer: (id: string, decision: Decision) => heldBack(client.answer(id, decision)),
  };
}
export type MatchesStore = ReturnType<typeof createMatchesStore>;
