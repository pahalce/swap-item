import { describe, expect, it } from "vite-plus/test";
import { knownPages, offsetOf, pageOf, readSearch, writeSearch } from "./paging.ts";

describe("URLから検索条件を読む", () => {
  it.each([
    ["条件なし", "", { query: "", offset: 0 }],
    ["検索語とページ位置", "q=%E6%9C%AC&offset=24", { query: "本", offset: 24 }],
    ["前後に空白のある検索語", "q=%20camera%20", { query: "camera", offset: 0 }],
  ])("%s の時、その条件が読み取られること", (_, search, expected) => {
    // Act
    const result = readSearch(search);

    // Assert
    expect(result).toEqual(expected);
  });

  it.each([
    ["負の位置", "offset=-12"],
    ["数値でない位置", "offset=abc"],
    ["小数の位置", "offset=1.5"],
    ["上限を超える位置", "offset=1000001"],
  ])("%s が指定された時、先頭ページとして扱われること", (_, search) => {
    // Act
    const result = readSearch(search);

    // Assert
    expect(result.offset).toBe(0);
  });

  it("200文字を超える検索語が指定された時、200文字に切り詰められること", () => {
    // Arrange
    const search = "q=" + "あ".repeat(201);

    // Act
    const result = readSearch(search);

    // Assert
    expect(result.query).toBe("あ".repeat(200));
  });
});

describe("検索条件をURLに書く", () => {
  it.each([
    ["条件なしの先頭ページ", { query: "", offset: 0 }, ""],
    ["検索語だけ", { query: "本", offset: 0 }, "?q=%E6%9C%AC"],
    ["2ページ目", { query: "", offset: 12 }, "?offset=12"],
    ["検索語と2ページ目", { query: "a b", offset: 12 }, "?q=a+b&offset=12"],
  ])("%s の時、不要な項目を含まないURLになること", (_, search, expected) => {
    // Act
    const result = writeSearch(search);

    // Assert
    expect(result).toBe(expected);
  });
});

describe("ページ番号", () => {
  it.each([
    [0, 1],
    [12, 2],
    [36, 4],
  ])("12件ずつの一覧で位置が %i の時、%i ページ目になること", (offset, page) => {
    // Act / Assert
    expect(pageOf(offset, 12)).toBe(page);
    expect(offsetOf(page, 12)).toBe(offset);
  });

  it("次のページがある時、現在の次のページまでが分かっているページ数になること", () => {
    // Act / Assert
    expect(knownPages(3, true)).toBe(4);
  });

  it("次のページがない時、現在のページが最後になること", () => {
    // Act / Assert
    expect(knownPages(3, false)).toBe(3);
  });
});
