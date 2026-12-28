import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";

import { holding, progressFrom } from "./domain.ts";
import type { Holding } from "./domain.ts";

const held = (id: string, facts: Partial<Omit<Holding, "id">> = {}) =>
  parse(holding, {
    id,
    title: null,
    status: "listed",
    liveLikes: 0,
    unanswered: 0,
    waiting: 0,
    ...facts,
  });
const stagesOf = (...holdings: ReadonlyArray<Holding>) =>
  progressFrom(holdings, 0).steps.map((step) =>
    step.stage === "unregistered" ? [step.stage] : [step.stage, step.items.map(({ id }) => id)],
  );

describe("本人の段階", () => {
  it.each([
    { name: "非公開", facts: { status: "private" }, stage: "unpublished" },
    { name: "公開中で「ほしい」がない", facts: {}, stage: "choosing" },
    { name: "公開中で「ほしい」がある", facts: { liveLikes: 1 }, stage: "waiting" },
    {
      name: "本人の返事を待つマッチがある",
      facts: { liveLikes: 1, unanswered: 1 },
      stage: "answering",
    },
  ] as const)("品が $name 時、$stage になること", ({ facts, stage }) => {
    expect(stagesOf(held("本", facts))).toEqual([[stage, ["本"]]]);
  });

  it.each([
    { name: "1つもない", holdings: [] },
    { name: "すべて交換済みの", holdings: [held("本", { status: "exchanged" })] },
  ])("品が $name 時、出品前の段階になること", ({ holdings }) => {
    expect(stagesOf(...holdings)).toEqual([["unregistered"]]);
  });

  it("品ごとに段階が違う時、本人の返事が要るものから順に、同じ段階の品をまとめること", () => {
    const stages = stagesOf(
      held("鞄", { status: "private" }),
      held("本", { liveLikes: 1 }),
      held("靴"),
      held("傘"),
      held("皿", { liveLikes: 1, unanswered: 1 }),
      held("笛", { status: "exchanged" }),
    );

    expect(stages).toEqual([
      ["answering", ["皿"]],
      ["choosing", ["靴", "傘"]],
      ["waiting", ["本"]],
      ["unpublished", ["鞄"]],
    ]);
  });
});

describe("交換の状況の集計", () => {
  it("品がない時、0件の集計を作らないこと", () => {
    expect(progressFrom([], 0).report).toBeNull();
  });

  it("品がある時、公開の状態ごとの品数と、全部の品のマッチの件数を数えること", () => {
    const holdings = [
      held("本", { unanswered: 1, waiting: 2 }),
      held("靴", { unanswered: 2, waiting: 2 }),
      held("傘"),
      held("鞄", { status: "private" }),
      held("皿", { status: "private" }),
      held("笛", { status: "exchanged" }),
    ];

    expect(progressFrom(holdings, 1000).report).toEqual({
      checkedAt: 1000,
      searching: 3,
      unpublished: 2,
      unanswered: 3,
      waiting: 4,
      exchanged: 1,
    });
  });
});
