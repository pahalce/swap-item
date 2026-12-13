import { array, object, parse } from "valibot";
import { expect, it } from "vite-plus/test";
import { itemId, listing, tags } from "../item/domain.ts";
import { ownerId } from "../shared/domain.ts";
import { exchangeCandidates } from "./domain.ts";

it("本人の別の品を経由しないと循環しない時、交換相手の候補に含めないこと", () => {
  // Arrange
  const mine = parse(object({ id: itemId, owner: ownerId, tags }), {
    id: "本",
    owner: "本人",
    tags: ["本"],
  });
  const listings = parse(array(listing), [
    { id: "靴", owner: "本人", revision: 1, tags: ["靴"], criteria: [["本"]] },
    { id: "鞄", owner: "他人", revision: 1, tags: ["鞄"], criteria: [["靴"]] },
  ]).map((item) => ({ ...item, title: null, description: null, status: "listed" as const }));

  // Act
  const result = exchangeCandidates({ ...mine, status: "draft" }, listings, {});

  // Assert
  expect(result.candidates).toEqual([]);
});
