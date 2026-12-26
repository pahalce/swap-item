import { parse, tuple } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { listing } from "../item/domain.ts";
import { pairsOf, signatureOf } from "./domain.ts";

const [book, ...others] = parse(tuple([listing, listing, listing, listing, listing]), [
  {
    id: "b本",
    owner: "本人",
    revision: 1,
    tags: ["本"],
    criteria: [["カメラ"]],
    interests: [{ target: "c時計", id: "選択1" }],
  },
  { id: "aカメラ", owner: "A", revision: 2, tags: ["カメラ"], criteria: [["本"]] },
  { id: "c時計", owner: "B", revision: 3, tags: ["時計"], criteria: [["本"]] },
  { id: "d靴", owner: "C", revision: 1, tags: ["靴"], criteria: [["本"]] },
  { id: "e自分のカメラ", owner: "本人", revision: 1, tags: ["カメラ"], criteria: [["本"]] },
]);
const [, clock] = others;

describe("お互いの希望が合う組", () => {
  it("相手の品がある時、条件か個別の選択で両方が希望している他人の品だけと組になること", () => {
    const pairs = pairsOf(book, others);

    expect(pairs.map((pair) => pair.map(({ give }) => give))).toEqual([
      ["aカメラ", "b本"],
      ["b本", "c時計"],
    ]);
  });
  it("条件のタグの一部だけを満たす品の時、組にならないこと", () => {
    const [mine, partly, fully] = parse(tuple([listing, listing, listing]), [
      { id: "本", owner: "本人", revision: 1, tags: ["本"], criteria: [["カメラ", "美品"]] },
      { id: "傷あり", owner: "A", revision: 1, tags: ["カメラ"], criteria: [["本"]] },
      { id: "美品", owner: "B", revision: 1, tags: ["カメラ", "美品"], criteria: [["本"]] },
    ]);

    const pairs = pairsOf(mine, [partly, fully]);

    expect(pairs.map((pair) => pair.map(({ give }) => give))).toEqual([["本", "美品"]]);
  });
  it("どちらの品から探しても、同じ提案として識別されること", () => {
    const signatures = [pairsOf(book, [clock]), pairsOf(clock, [book])].flat().map(signatureOf);

    expect(signatures).toEqual(["b本.1.選択1_c時計.3", "b本.1.選択1_c時計.3"]);
  });
});
