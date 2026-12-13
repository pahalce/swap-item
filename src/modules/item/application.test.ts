import { array, parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { ownerId } from "../shared/domain.ts";
import { itemActions } from "./application.ts";
import { inventoryItem, itemId } from "./domain.ts";
import type { ItemRepository } from "./ports.ts";

const book = parse(itemId, "本");
function repository(status: "listed" | "exchanged", changed: boolean) {
  const saved: Array<Parameters<ItemRepository["setCriteria"]>> = [];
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
          status,
        },
      ]),
    setCriteria: async (...args) => {
      saved.push(args);
      return changed;
    },
    offered: async () => [true],
    remove: async () => null,
  };
  return { saved, actions: itemActions(store, parse(ownerId, "本人"), () => 0) };
}

describe("交換条件の設定", () => {
  it("表記や順序の異なる同じ希望を指定した時、本人の品に重複のない条件を保存すること", async () => {
    // Arrange
    const { actions, saved } = repository("listed", true);

    // Act
    await actions.setConditions({
      itemId: book,
      alternatives: [
        ["美品", "ＣＤ"],
        ["cd", "美品", "美品"],
      ],
    });

    // Assert
    expect(saved).toEqual([["本人", "本", [["cd", "美品"]], undefined]]);
  });

  it.each([
    { name: "交換済みの本人の品", item: "本", status: "exchanged", error: "item_exchanged" },
    { name: "本人の一覧にない品", item: "他人の品", status: "listed", error: "item_not_found" },
  ] as const)(
    "$name の条件を変更できなかった時、$error として理由を区別すること",
    async ({ item, status, error }) => {
      // Arrange
      const { actions } = repository(status, false);

      // Act
      const result = await actions.setConditions({
        itemId: parse(itemId, item),
        alternatives: [["時計"]],
      });

      // Assert
      expect(result).toEqual({ ok: false, error });
    },
  );
});
