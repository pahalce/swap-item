import { parse } from "valibot";
import { it, expect } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { itemId, tags } from "../../../modules/item/domain.ts";
import { ownerId } from "../../../modules/shared/domain.ts";
import { d1Items } from "./items.ts";

const d1 = setupTestD1();
it("未交換の品が19件の時、同時登録しても本人の品は20件までに収まること", async () => {
  // Arrange
  const items = d1Items(d1.client);
  const add = (id: string, owner = "a") =>
    items.add({
      owner: parse(ownerId, owner),
      id: parse(itemId, id),
      title: null,
      description: "本",
      preference: null,
      photo: "https://example.org/item.jpg",
      video: null,
      tags: parse(tags, ["本"]),
      status: "draft",
      createdAt: 0,
    });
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
