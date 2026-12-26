import { parse, safeParse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import {
  draftItem,
  itemId,
  registerItem,
  searchText,
  toCriteria,
  toTags,
  unmatchedAlternatives,
} from "./domain.ts";

const source = { id: parse(itemId, "品"), video: "/items/videos/品", photo: null };
const videoAnalysis = { title: " 文庫本 ", description: "表紙に傷", tags: ["本"] };

describe("登録する品の状態", () => {
  it.each([
    { name: "条件がない", terms: {}, status: "draft" },
    {
      name: "条件があり公開を指定した",
      terms: { alternatives: [["時計"]], searchable: true },
      status: "listed",
    },
    {
      name: "条件があり非公開を指定した",
      terms: { alternatives: [["時計"]], searchable: false },
      status: "private",
    },
  ])("$name 時、$status の品になること", ({ terms, status }) => {
    const input = { videoAnalysis, ...terms };

    const item = draftItem(input, source);

    expect(item).toMatchObject({ ok: true, value: { title: "文庫本", status } });
  });
});

describe("登録する品の文面", () => {
  it.each([
    { title: "本", accepted: true },
    { title: "青い フィルムカメラ", accepted: true },
    { title: "  ", accepted: false },
    { title: "文庫本\n10冊", accepted: false },
    { title: "\n文庫本", accepted: false },
    { title: "文庫本\n", accepted: false },
  ])("品名が $title の時、1行の文字なら受け付けること（$accepted）", ({ title, accepted }) => {
    const input = { videoAnalysis: { ...videoAnalysis, title } };

    const { success } = safeParse(registerItem, input);

    expect(success).toBe(accepted);
  });

  it("説明と希望の前後に空白がある時、取り除いて登録すること", () => {
    const input = {
      videoAnalysis: { ...videoAnalysis, description: " 表紙に傷 " },
      preference: " 靴がほしい ",
    };

    const item = draftItem(input, source);

    expect(item).toMatchObject({
      ok: true,
      value: { description: "表紙に傷", preference: "靴がほしい" },
    });
  });

  it("品名や説明がなく全角と大文字を含む時、検索用の文に表記をそろえて残る語だけを並べること", () => {
    const tags = toTags(["本"]);

    const texts = tags.ok
      ? [searchText("ＣＤ付き", tags.value, "BOOK"), searchText(null, tags.value, null)]
      : [];

    expect(texts).toEqual(["book cd付き 本", "本"]);
  });
});

describe("交換条件", () => {
  it("同じ条件を違う順で指定した時、同じ条件として扱われること", () => {
    const [one, other] = [
      toCriteria([["時計"], ["美品", "カメラ"]]),
      toCriteria([["カメラ", "美品"], ["時計"]]),
    ];

    expect(one).toEqual({ ok: true, value: [["カメラ", "美品"], ["時計"]] });
    expect(other).toEqual(one);
  });

  it("一部の条件だけに合う品がある時、合う品がない条件だけを返すこと", () => {
    const wanted = toCriteria([["カメラ"], ["時計"]]);

    const unmatched = wanted.ok ? unmatchedAlternatives(wanted.value, [true, false]) : [];

    expect(unmatched).toEqual([["時計"]]);
  });
});

describe("タグの正規化", () => {
  it("全角・大文字・重複を含むタグを指定した時、同じ表記にそろえて重複を除くこと", () => {
    const input = { videoAnalysis: { ...videoAnalysis, tags: ["ＣＤ", "cd ", "美品"] } };

    const item = draftItem(input, source);

    expect(item).toMatchObject({ ok: true, value: { tags: ["cd", "美品"] } });
  });

  it("正規化で64字を超えるタグを指定した時、不正なタグとして拒否されること", () => {
    const input = { videoAnalysis: { ...videoAnalysis, tags: ["㍍".repeat(17)] } };

    const item = draftItem(input, source);

    expect(item).toEqual({ ok: false, error: "invalid_tags" });
  });
});
