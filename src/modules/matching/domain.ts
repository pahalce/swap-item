import { nullable, number, object, string } from "valibot";
import type { InferOutput } from "valibot";
import type { ProposalId } from "../exchange/domain.ts";
import { inventoryItem, itemId } from "../item/domain.ts";
import type { ItemId } from "../item/domain.ts";
import { some } from "../shared/domain.ts";

export type Pair = { itemId: ItemId; targetId: ItemId };
export type MatchIfMutual = (pair: Pair) => Promise<ProposalId | null>;

export const holding = object({
  id: itemId,
  title: nullable(string()),
  status: inventoryItem.entries.status,
  liveLikes: number(),
  choosable: some,
  unanswered: number(),
  waiting: number(),
});
export type Holding = InferOutput<typeof holding>;

const itemStages = ["answering", "choosing", "waiting", "exhausted", "unpublished"] as const;
type ItemStage = (typeof itemStages)[number];
export type Step = { stage: "unregistered" } | { stage: ItemStage; items: ReadonlyArray<Holding> };

function stageOf({ status, unanswered, liveLikes, choosable }: Holding): ItemStage | null {
  if (status !== "listed") {
    return status === "private" ? "unpublished" : null;
  }
  if (unanswered) {
    return "answering";
  }
  if (liveLikes) {
    return "waiting";
  }
  return choosable ? "choosing" : "exhausted";
}

function stepsFrom(holdings: ReadonlyArray<Holding>): ReadonlyArray<Step> {
  const steps = itemStages.flatMap((stage) => {
    const items = holdings.filter((held) => stageOf(held) === stage);
    return items.length ? [{ stage, items }] : [];
  });
  return steps.length ? steps : [{ stage: "unregistered" }];
}

function reportFrom(holdings: ReadonlyArray<Holding>, checkedAt: number) {
  const having = (status: Holding["status"]) =>
    holdings.filter((held) => held.status === status).length;
  return {
    checkedAt,
    searching: having("listed"),
    unpublished: having("private"),
    unanswered: holdings.reduce((sum, held) => sum + held.unanswered, 0),
    waiting: holdings.reduce((sum, held) => sum + held.waiting, 0),
    exchanged: having("exchanged"),
  };
}
export type MatchingReport = ReturnType<typeof reportFrom>;

export function progressFrom(holdings: ReadonlyArray<Holding>, checkedAt: number) {
  return {
    steps: stepsFrom(holdings),
    report: holdings.length ? reportFrom(holdings, checkedAt) : null,
  };
}
export type Progress = ReturnType<typeof progressFrom>;
