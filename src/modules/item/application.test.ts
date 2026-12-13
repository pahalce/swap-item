import { expect, it } from "vite-plus/test";
import { itemActions } from "./application.ts";
import type { ItemRepository } from "./ports.ts";

it("表記や順序の異なる同じ希望を指定した時、本人の品に重複のない条件を保存すること", async () => {
  // Arrange
  const saved: Array<Parameters<ItemRepository["setCriteria"]>> = [];
  const actions = itemActions(
    {
      add: async () => true,
      inventory: async () => [],
      setCriteria: async (...args) => {
        saved.push(args);
        return true;
      },
    },
    () => "unused",
    "本人",
  );

  // Act
  await actions.setConditions({
    itemId: "本",
    alternatives: [
      ["美品", "ＣＤ"],
      ["cd", "美品", "美品"],
    ],
  });

  // Assert
  expect(saved).toEqual([["本人", "本", [["cd", "美品"]], undefined]]);
});
