import { array, parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { listing } from "../item/domain.ts";
import { searchSteps } from "./domain.ts";

describe("循環交換の人数制限", () => {
  it.each([
    { size: 2, count: 1 },
    { size: 5, count: 1 },
    { size: 6, count: 0 },
  ])("$size 人だけで循環する時、提案が $count 件になること", ({ size, count }) => {
    // Arrange
    const listings = parse(
      array(listing),
      Array.from({ length: size }, (_, i) => ({
        owner: String(i),
        id: String(i),
        revision: 1,
        tags: [String(i)],
        criteria: [[String((i + 1) % size)]],
      })),
    );

    // Act
    const proposals = [...searchSteps(listings, null, () => true)].filter((step) => step.cycle);

    // Assert
    expect(proposals).toHaveLength(count);
  });
});
