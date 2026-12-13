import { expect, it } from "vite-plus/test";
import { exchangeCandidates } from "./domain.ts";

it("本人の別の品を経由しないと循環しない時、交換相手の候補に含めないこと", () => {
  // Arrange
  const mine = { id: "本", owner: "本人", tags: ["本"], criteria: null, searchable: true };
  const listings = [
    {
      id: "靴",
      owner: "本人",
      description: "靴",
      tags: ["靴"],
      criteria: [["本"]],
      searchable: true,
    },
    {
      id: "鞄",
      owner: "他人",
      description: "鞄",
      tags: ["鞄"],
      criteria: [["靴"]],
      searchable: true,
    },
  ];

  // Act
  const result = exchangeCandidates(mine, listings, {});

  // Assert
  expect(result.candidates).toEqual([]);
});
