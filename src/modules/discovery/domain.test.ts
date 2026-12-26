import { array, object, parse, tuple } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { itemId, listing, tags } from "../item/domain.ts";
import { ownerId } from "../shared/domain.ts";
import {
  card,
  dealDeck,
  describeCards,
  emptySearch,
  exchangeCandidates,
  searchTerms,
  simulateMatching,
} from "./domain.ts";

const mine = {
  ...parse(object({ id: itemId, owner: ownerId, tags }), { id: "本", owner: "本人", tags: ["本"] }),
  status: "listed" as const,
  criteria: parse(listing.entries.criteria, [["時計"]]),
};
const [camera, bag, clock] = parse(tuple([listing, listing, listing]), [
  { id: "カメラ", owner: "A", revision: 1, tags: ["カメラ"], criteria: [["本"]] },
  {
    id: "鞄",
    owner: "B",
    revision: 1,
    tags: ["鞄"],
    criteria: [["絵"]],
    interests: [
      { target: "別の品", id: "選択1" },
      { target: "本", id: "選択2" },
    ],
  },
  { id: "時計", owner: "C", revision: 1, tags: ["時計"], criteria: [["絵"]] },
]);
const published = <T>(item: T) => ({
  ...item,
  title: null,
  description: null,
  status: "listed" as const,
});
const listings = [camera, bag, clock].map(published);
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
  it.each([
    { count: 20, hasMore: false },
    { count: 21, hasMore: true },
  ])(
    "候補が $count 件の時、20件まで渡し、続きの有無が $hasMore になること",
    ({ count, hasMore }) => {
      const cards = cardsOf(Array.from({ length: count }, (_, index) => `品${index}`));

      const deck = dealDeck(mine, listings, cards, (candidates) => candidates);

      expect(deck.cards).toHaveLength(20);
      expect(deck.hasMore).toBe(hasMore);
    },
  );
});

describe("カードに添える情報", () => {
  it("相手が自分の別の品だけを選んでいる時、自分の品を希望していると伝えないこと", () => {
    const choosesAnother = {
      ...published(bag),
      interests: [{ target: parse(itemId, "別の品"), id: "選択" }],
    };

    const [described] = describeCards(mine, [choosesAnother], cardsOf(["鞄"]));

    expect(described?.wantsYours).toBe(false);
  });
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

describe("検索の範囲", () => {
  it("件数と位置を指定しない時、先頭から10件を探すこと", () => {
    const search = searchTerms({ query: "カメラ" });

    expect(search).toMatchObject({ tags: [], limit: 10, offset: 0 });
  });

  it("件数と位置を指定した時、指定どおりに探すこと", () => {
    const search = searchTerms({ query: "カメラ", limit: 3, offset: 6 });

    expect(search).toMatchObject({ limit: 3, offset: 6 });
  });
});

describe("検索結果がない理由", () => {
  it.each([
    { name: "日本語だけで探した", input: { keywords: ["カメラ"] }, ascii: false, tagged: false },
    { name: "英語の語を含めた", input: { keywords: ["camera", "靴"] }, ascii: true, tagged: false },
    {
      name: "英字交じりの語で探した",
      input: { keywords: ["cdケース", "中古cd"] },
      ascii: false,
      tagged: false,
    },
    { name: "必須タグを付けた", input: { tags: ["美品"] }, ascii: false, tagged: true },
  ])("$name 時、見直す点が分かること", ({ input, ascii, tagged }) => {
    const query = searchTerms(input);

    const empty = emptySearch(query, true);

    expect(empty).toEqual({ cause: "no_match", asciiTerms: ascii, requiredTags: tagged });
  });

  it("公開中の品が1件もない時、探し方ではなく品がないことが理由になること", () => {
    const query = searchTerms({ keywords: ["camera"] });

    const empty = emptySearch(query, false);

    expect(empty).toEqual({ cause: "no_listings" });
  });
});

const wantingMine = [camera, bag, { ...clock, criteria: camera.criteria }].map(published);

describe("条件を変えた時の試算", () => {
  it("交換相手になれる品がある時、変更前後の件数と増減を数えること", () => {
    const hidden = { ...published(camera), status: "private" as const };
    const proposed = parse(listing.entries.criteria, [["カメラ"], ["鞄"]]);

    const simulated = simulateMatching(mine, [...wantingMine, hidden], proposed);

    expect(simulated).toEqual({ current: 1, simulated: 2, added: 2, removed: 1 });
  });

  it("今の条件にも新しい条件にも合う品がある時、増減に数えないこと", () => {
    const simulated = simulateMatching(mine, wantingMine, mine.criteria);

    expect(simulated).toEqual({ current: 1, simulated: 1, added: 0, removed: 0 });
  });
});

const inOrder = <T>(candidates: ReadonlyArray<T>) => candidates;

describe("交換相手の候補", () => {
  it("自分の希望に条件か個別の選択で合う品がある時、合うと分かること", () => {
    const pickedBag = {
      ...mine,
      interests: [
        { target: bag.id, id: "選択1" },
        { target: parse(itemId, "別の品"), id: "選択2" },
      ],
    };

    const { candidates } = exchangeCandidates(pickedBag, wantingMine, inOrder, {});

    expect(candidates.map(({ id, match }) => [id, match.matchesYourConditions])).toEqual([
      ["カメラ", false],
      ["鞄", true],
      ["時計", true],
    ]);
  });

  it("条件に合わず、個別に選んだ品もない時、合わないと分かること", () => {
    const { candidates } = exchangeCandidates(mine, [published(camera)], inOrder, {});

    expect(candidates.map(({ match }) => match.matchesYourConditions)).toEqual([false]);
  });

  it.each([
    { name: "件数を超える", options: { limit: 2 }, expected: ["カメラ", "鞄"], hasMore: true },
    {
      name: "件数ちょうどの",
      options: { limit: 3 },
      expected: ["カメラ", "鞄", "時計"],
      hasMore: false,
    },
    {
      name: "見終えた品を除いた",
      options: { excludeItemIds: [camera.id] },
      expected: ["鞄", "時計"],
      hasMore: false,
    },
  ])("$name 候補の時、$expected を返すこと", ({ options, expected, hasMore }) => {
    const result = exchangeCandidates(mine, wantingMine, inOrder, options);

    expect(result.candidates.map(({ id }) => id)).toEqual(expected);
    expect(result.hasMore).toBe(hasMore);
  });
});
