import { array, object, parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { itemId, listing, tags } from "../item/domain.ts";
import { ownerId } from "../shared/domain.ts";
import { card, dealDeck, describeCards, searchTerms } from "./domain.ts";

const mine = {
  ...parse(object({ id: itemId, owner: ownerId, tags }), { id: "本", owner: "本人", tags: ["本"] }),
  status: "listed" as const,
  criteria: parse(listing.entries.criteria, [["時計"]]),
};
const listings = parse(array(listing), [
  { id: "カメラ", owner: "A", revision: 1, tags: ["カメラ"], criteria: [["本"]] },
  {
    id: "鞄",
    owner: "B",
    revision: 1,
    tags: ["鞄"],
    criteria: [["絵"]],
    interests: [{ target: "本", id: "選択1" }],
  },
  { id: "時計", owner: "C", revision: 1, tags: ["時計"], criteria: [["絵"]] },
]).map((item) => ({ ...item, title: null, description: null, status: "listed" as const }));
const cardsOf = (ids: Array<string>) =>
  parse(
    array(card),
    ids.map((id) => ({ id, title: id, description: null, photo: null, video: null, tags: [id] })),
  );

describe("スワイプする品の並び", () => {
  it("推薦ロジックを渡した時、品ごとの希望の情報をもとに、そのロジックが決めた順に並ぶこと", () => {
    const cards = cardsOf(["時計", "カメラ", "鞄"]);

    const deck = dealDeck(mine, listings, cards, (candidates) =>
      ["picked", "conditions", null].flatMap((want) =>
        candidates.filter(({ theyWant }) => theyWant === want),
      ),
    );

    expect(deck.cards.map(({ id }) => id)).toEqual(["鞄", "カメラ", "時計"]);
    expect(deck.hasMore).toBe(false);
  });
  it("一度に渡す20件を超える時、続きがあると分かること", () => {
    const cards = cardsOf(Array.from({ length: 21 }, (_, index) => `品${index}`));

    const deck = dealDeck(mine, listings, cards, (candidates) => candidates);

    expect(deck.cards).toHaveLength(20);
    expect(deck.hasMore).toBe(true);
  });
});

describe("カードに添える情報", () => {
  it("相手の希望と自分の希望が異なる品がある時、それぞれを区別して伝えること", () => {
    const described = describeCards(mine, listings, cardsOf(["カメラ", "鞄", "時計"]));

    expect(described.map(({ wantsYours, wanted }) => ({ wantsYours, wanted }))).toEqual([
      { wantsYours: true, wanted: false },
      { wantsYours: true, wanted: false },
      { wantsYours: false, wanted: true },
    ]);
  });
});

describe("自然文の検索語", () => {
  it.each([
    "カメラを探して",
    "カメラを探しています",
    "カメラを探してる",
    "カメラを探してください",
    "カメラを探したい",
    "カメラを探す",
    "カメラがほしい",
    "カメラが欲しいです",
    "カメラが欲しくて",
  ])("「%s」と頼まれた時、カメラだけで探すこと", (query) => {
    const { terms } = searchTerms({ query });

    expect(terms).toEqual(["カメラ"]);
  });
});
