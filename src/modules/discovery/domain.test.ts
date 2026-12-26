import { describe, expect, it } from "vite-plus/test";
import { emptySearch, searchTerms } from "./domain.ts";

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
