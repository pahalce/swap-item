import { it, expect } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { d1Items } from "./items.ts";

const d1 = setupTestD1();
const unlisted = { criteria: null, searchText: null, createdAt: 0 };
it("未交換の品が19件の時、同時登録しても本人の品は20件までに収まること", async () => {
  // Arrange
  const items = d1Items(d1.client);
  const add = (id: string, owner = "a") =>
    items.add({
      owner,
      id,
      tags: ["本"],
      description: "本",
      photo: "https://example.org/item.jpg",
      ...unlisted,
    });
  for (let i = 0; i < 19; i++) {
    await add(String(i));
  }

  // Act
  const results = await Promise.all([add("x"), add("y")]);
  const other = await add("z", "b");

  // Assert
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(await items.inventory("a")).toHaveLength(20);
  expect(other).toBe(true);
});
