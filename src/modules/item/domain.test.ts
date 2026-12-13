import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { draftItem, itemId } from "./domain.ts";

const source = { id: parse(itemId, "品"), video: "/items/videos/品" };
const videoAnalysis = { title: " 文庫本 ", description: "表紙に傷", tags: ["本"] };

describe("登録する品の状態", () => {
  it.each([
    { name: "条件がない", terms: {}, status: "draft" },
    { name: "条件があり公開指定がない", terms: { alternatives: [["時計"]] }, status: "listed" },
    {
      name: "条件があり非公開を指定した",
      terms: { alternatives: [["時計"]], searchable: false },
      status: "private",
    },
  ])("$name 時、$status の品になること", ({ terms, status }) => {
    // Arrange
    const input = { videoAnalysis, ...terms };

    // Act
    const item = draftItem(input, source);

    // Assert
    expect(item).toMatchObject({ ok: true, value: { title: "文庫本", status } });
  });

  it.each([true, false])(
    "条件なしで公開設定 %s を指定した時、公開には条件が必要として拒否されること",
    (searchable) => {
      // Arrange
      const input = { videoAnalysis, searchable };

      // Act
      const item = draftItem(input, source);

      // Assert
      expect(item).toEqual({ ok: false, error: "publish_requires_conditions" });
    },
  );
});

describe("タグの正規化", () => {
  it("全角・大文字・重複を含むタグを指定した時、同じ表記にそろえて重複を除くこと", () => {
    // Arrange
    const input = { videoAnalysis: { ...videoAnalysis, tags: ["ＣＤ", "cd ", "美品"] } };

    // Act
    const item = draftItem(input, source);

    // Assert
    expect(item).toMatchObject({ ok: true, value: { tags: ["cd", "美品"] } });
  });

  it("正規化で64字を超えるタグを指定した時、不正なタグとして拒否されること", () => {
    // Arrange: "㍍" is one character that NFKC expands to four ("メートル").
    const input = { videoAnalysis: { ...videoAnalysis, tags: ["㍍".repeat(17)] } };

    // Act
    const item = draftItem(input, source);

    // Assert
    expect(item).toEqual({ ok: false, error: "invalid_tags" });
  });
});
