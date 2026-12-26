import { array, parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { ownerId } from "../shared/domain.ts";
import { itemActions } from "./application.ts";
import { inventoryItem, itemId } from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

const book = parse(itemId, "本");
function repository() {
  const saved: Array<Parameters<ItemRepository["setCriteriaAndCancelProposals"]>> = [];
  const store: ItemRepository = {
    add: async () => "added",
    inventory: async () =>
      parse(array(inventoryItem), [
        {
          id: book,
          title: null,
          description: null,
          preference: null,
          photo: null,
          video: null,
          tags: ["本"],
          criteria: [["cd", "美品"]],
          status: "listed",
        },
      ]),
    setCriteriaAndCancelProposals: async (...args) => {
      saved.push(args);
      return true;
    },
    offeredByOthers: async () => [true],
    removeWithProposals: async () => null,
  };
  return {
    saved,
    actions: itemActions(
      store,
      parse(ownerId, "本人"),
      async () => [],
      () => 0,
    ),
  };
}

describe("交換条件の設定", () => {
  it("表記や順序の異なる同じ希望を指定した時、本人の品に重複のない条件を保存すること", async () => {
    const { actions, saved } = repository();

    await actions.setConditions({
      itemId: book,
      alternatives: [
        ["美品", "ＣＤ"],
        ["cd", "美品", "美品"],
      ],
    });

    expect(saved).toEqual([["本人", "本", [["cd", "美品"]], undefined]]);
  });
});
