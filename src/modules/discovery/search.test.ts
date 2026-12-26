import { describe, expect, it } from "vite-plus/test";
import { searchTerms } from "./domain.ts";

describe("検索語の切り出し", () => {
  it.each([
    {
      name: "助詞を含む文",
      input: { query: "登山で使えるケトル" },
      terms: ["ケトル", "登山"],
    },
    { name: "全角の英字", input: { query: "ＣＤ" }, terms: ["cd"] },
    {
      name: "文とキーワードの重複",
      input: { query: "ケトル", keywords: ["ケトル", "やかん"] },
      terms: ["やかん", "ケトル"],
    },
    { name: "助詞だけの文", input: { query: "を" }, terms: [] },
  ])("$name の時、$terms で探すこと", ({ input, terms }) => {
    const search = searchTerms(input);

    expect(search.terms).toEqual(terms);
  });
});
