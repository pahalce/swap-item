import { array, object, parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { itemId, listing, tags } from "../item/domain.ts";
import { ownerId } from "../shared/domain.ts";
import { card, dealDeck, describeCards, exchangeCandidates, matchOf } from "./domain.ts";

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

// 本 ← カメラ（2人）、本 ← 鞄 ← 靴（3人）。時計は誰ともつながらない。
const mine = {
  ...parse(object({ id: itemId, owner: ownerId, tags }), { id: "本", owner: "本人", tags: ["本"] }),
  status: "draft" as const,
};
const listings = parse(array(listing), [
  { id: "カメラ", owner: "A", revision: 1, tags: ["カメラ"], criteria: [["本"]] },
  { id: "鞄", owner: "B", revision: 1, tags: ["鞄"], criteria: [["本"]] },
  { id: "靴", owner: "C", revision: 1, tags: ["靴"], criteria: [["鞄"]] },
  { id: "時計", owner: "D", revision: 1, tags: ["時計"], criteria: [["絵"]] },
]).map((item) => ({ ...item, title: null, description: null, status: "listed" as const }));
const cardsOf = (ids: Array<string>) =>
  parse(
    array(card),
    ids.map((id) => ({ id, title: id, description: null, photo: null, video: null, tags: [id] })),
  );

describe("スワイプする品の並び", () => {
  it("交換につながる品がある時、必要な人数の少ない順に先頭へ並ぶこと", () => {
    // Arrange
    const cards = cardsOf(["時計", "靴", "カメラ"]);

    // Act
    const deck = dealDeck(mine, listings, cards);

    // Assert
    expect(deck.cards.map(({ id }) => id)).toEqual(["カメラ", "靴", "時計"]);
    expect(deck.hasMore).toBe(false);
  });
  it("一度に渡す20件を超える時、続きがあると分かること", () => {
    // Arrange
    const cards = cardsOf(Array.from({ length: 21 }, (_, index) => `品${index}`));

    // Act
    const deck = dealDeck(mine, listings, cards);

    // Assert
    expect(deck.cards).toHaveLength(20);
    expect(deck.hasMore).toBe(true);
  });
});

describe("カードに添える情報", () => {
  it("つながり方と希望の一致が異なる品がある時、それぞれを区別して伝えること", () => {
    // Arrange
    const wanting = {
      ...mine,
      status: "listed" as const,
      criteria: parse(listing.entries.criteria, [["時計"]]),
    };

    // Act
    const described = describeCards(wanting, listings, cardsOf(["カメラ", "靴", "時計"]));

    // Assert
    expect(described.map(({ participants, wanted }) => ({ participants, wanted }))).toEqual([
      { participants: 2, wanted: false },
      { participants: 3, wanted: false },
      { participants: null, wanted: true },
    ]);
  });
});

describe("右スワイプの結果", () => {
  it.each([
    ["相手も自分の品を希望している", "カメラ", { participants: 2 }],
    ["間に1人入れば輪になる", "靴", { participants: 3 }],
    ["自分の品を希望する人につながらない", "時計", null],
  ])("%s時、%sでの一致は%oになること", (_, target, expected) => {
    // Arrange
    const id = parse(itemId, target);

    // Act
    const match = matchOf(mine, listings, id);

    // Assert
    expect(match).toEqual(expected);
  });
});
