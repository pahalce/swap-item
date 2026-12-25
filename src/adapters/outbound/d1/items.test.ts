import { parse } from "valibot";
import { it, expect } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { draftItem } from "../../../../tests/items.ts";
import { ownerId } from "../../../modules/shared/domain.ts";
import { d1Items } from "./items.ts";

const d1 = setupTestD1();
it("未交換の品が19件の時、同時登録しても本人の品は20件までに収まること", async () => {
  // Arrange
  const items = d1Items(d1.client);
  const add = (id: string, owner = "a") => items.add(draftItem(id, owner));
  for (let i = 0; i < 19; i++) {
    await add(String(i));
  }

  // Act
  const results = await Promise.all([add("x"), add("y")]);
  const other = await add("z", "b");

  // Assert
  expect(results.toSorted()).toEqual(["added", "limit_reached"]);
  expect(await items.inventory(parse(ownerId, "a"))).toHaveLength(20);
  expect(other).toBe("added");
});
