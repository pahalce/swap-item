import { describe, expect, it } from "vite-plus/test";
import { recommenders } from "./domain.ts";

const candidates = [
  { id: "新着", theyWant: null, youWant: false },
  { id: "自分の条件に合う", theyWant: null, youWant: true },
  { id: "相手の条件に合う", theyWant: "conditions", youWant: false },
  { id: "お互いの条件に合う", theyWant: "conditions", youWant: true },
  { id: "相手が選んだ", theyWant: "picked", youWant: false },
  { id: "同じ条件で古い", theyWant: null, youWant: false },
] as const;

describe("候補の並べ方", () => {
  it.each([
    {
      name: "wantedByThem",
      order: [
        "相手が選んだ",
        "お互いの条件に合う",
        "相手の条件に合う",
        "自分の条件に合う",
        "新着",
        "同じ条件で古い",
      ],
    },
    {
      name: "newest",
      order: [
        "新着",
        "自分の条件に合う",
        "相手の条件に合う",
        "お互いの条件に合う",
        "相手が選んだ",
        "同じ条件で古い",
      ],
    },
  ] as const)("$name を使う時、決めた優先順に並ぶこと", ({ name, order }) => {
    // Act
    const ranked = recommenders[name](candidates);

    // Assert
    expect(ranked.map(({ id }) => id)).toEqual(order);
  });
});
