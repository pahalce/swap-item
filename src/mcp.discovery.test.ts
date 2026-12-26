import { describe, expect, it } from "vite-plus/test";

import { book, rejected, setupMcp } from "../tests/mcp.ts";

const { call, publish, list, register, proposal, vote } = setupMcp();

describe("AIの商品検索と自動提案", () => {
  it("自然文で検索した時、語句が一致した品と検索に依存しない未回答提案を分けて返すこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    const id = await list("c", "キャンプ用ケトル", "靴");

    // Act
    const result = await call("a", "search_items", { query: "キャンプで使えるケトルを探して" });

    // Assert
    expect(result).toMatchObject({
      items: [{ id, description: "キャンプ用ケトル" }],
      recommendations: [{ status: "pending", decision: null, receive: { description: "時計" } }],
    });
    expect(await call("a", "list_interests")).toEqual([]);
  });

  it("キーワードと必須タグを併用した時、公開中の他人の品の検索用情報だけが返ること", async () => {
    // Arrange
    const description = "軽いＡＢＣテント";
    const tags = ["キャンプ", "美品"];
    const tent = { title: "テント", description, tags };
    const id = await register("b", tent);
    for (const [user, itemId, searchable] of [
      ["a", await register("a", tent), true],
      ["b", id, true],
      ["c", await register("c", tent), false],
      ["d", await register("d", { ...tent, tags: ["キャンプ"] }), true],
    ] as const) {
      await call(user, "set_conditions", { itemId, alternatives: [["時計"]], searchable });
    }
    await register("c", tent);

    // Act
    const result = await call("a", "search_items", { keywords: ["abc", "バーナー"], tags });

    // Assert
    expect(result).toEqual({
      items: [{ id, title: "テント", description, tags }],
      nextOffset: null,
      recommendations: [],
    });
  });

  it("タグ検索をページ分けした時、未交換の品を重複なく取得できること", async () => {
    // Arrange
    const ids = [await list("b", "ＣＤ", "本"), await list("c", "ＣＤ", "時計")].sort();

    // Act
    const first = await call("a", "search_items", { tags: ["cd"], limit: 1 });
    const second = await call("a", "search_items", { tags: ["cd"], limit: 1, offset: 1 });

    // Assert
    expect(first).toMatchObject({ items: [{ id: ids[0] }], nextOffset: 1 });
    expect(second).toMatchObject({ items: [{ id: ids[1] }], nextOffset: null });
  });

  it("自分の品を希望する人の品を候補に追加した時、タグ条件を維持しながらすぐ提案し、承認後は検索対象から外すこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    const targetId = await list("b", "バーナー", "本");
    const before = await call("a", "list_proposals");

    // Act
    const added = await call("a", "register_interest", { itemId, targetId });
    const again = await call("a", "register_interest", { itemId, targetId });
    const interests = await call("a", "list_interests");
    const proposals = await call("a", "list_proposals");
    const id = await proposal("a");
    await vote("a", id);
    const afterVote = await call("a", "search_items", { tags: ["バーナー"] });
    const last = await vote("b", id);

    // Assert
    expect(before).toEqual([]);
    expect(added).toEqual({ itemId, targetId, proposalId: id });
    expect(again).toEqual(added);
    expect(interests).toMatchObject([{ itemId, targetId }]);
    expect(proposals).toMatchObject([
      { reason: expect.stringContaining("「ほしい」"), decision: null, receive: { id: targetId } },
    ]);
    expect(afterVote).toMatchObject({ recommendations: [] });
    expect(last).toEqual({ status: "accepted" });
    expect(await call("a", "list_items")).toMatchObject([{ criteria: [["時計"]] }]);
    expect(await call("a", "search_items", { tags: ["バーナー"] })).toMatchObject({ items: [] });
  });

  it("お互いに相手の品を候補に追加した時だけ、提案が届くこと", async () => {
    // Arrange
    const mine = await list("a", "本", "時計");
    const theirs = await list("b", "靴", "鞄");

    // Act
    const first = await call("a", "register_interest", { itemId: mine, targetId: theirs });
    const waiting = await call("b", "list_proposals");
    const second = await call("b", "register_interest", { itemId: theirs, targetId: mine });

    // Assert
    expect(first).toMatchObject({ proposalId: null });
    expect(waiting).toEqual([]);
    expect(second).toMatchObject({ proposalId: await proposal("a") });
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "pending" }]);
  });

  it.each(["解除", "非公開"])(
    "個別候補を%sにした時、その候補に依存する提案だけを無効にすること",
    async (action) => {
      // Arrange
      const itemId = await list("a", "本", "時計");
      const targetId = await list("b", "靴", "本");
      await list("c", "時計", "本");
      await call("a", "register_interest", { itemId, targetId });
      const before = await call("b", "list_proposals");

      // Act
      if (action === "解除") {
        await call("a", "remove_interest", { itemId, targetId });
      } else {
        await call("b", "set_conditions", {
          itemId: targetId,
          alternatives: [["本"]],
          searchable: false,
        });
      }

      // Assert
      expect(before).toMatchObject([{ status: "pending" }]);
      expect(await call("b", "list_proposals")).toMatchObject([{ status: "cancelled" }]);
      expect(await call("c", "list_proposals")).toMatchObject([{ status: "pending" }]);
      expect(await call("a", "list_interests")).toEqual([]);
    },
  );

  it("他人の品を操作したり本人の品や非公開品を指定した時、個別候補に追加できないこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    const targetId = await list("b", "時計", "本");
    const mine = await list("a", "靴", "時計");

    // Act
    const foreign = await call("c", "register_interest", { itemId, targetId });
    const self = await call("a", "register_interest", { itemId, targetId: mine });
    await call("b", "set_conditions", {
      itemId: targetId,
      alternatives: [["本"]],
      searchable: false,
    });
    const hidden = await call("a", "register_interest", { itemId, targetId });

    // Assert
    expect([foreign, self, hidden]).toEqual(Array(3).fill(rejected("「ほしい」に入れられません")));
  });
});

describe("タグの不一致の検知", () => {
  it("英語の語句で検索して一致しない時、空の結果と日本語に言い換える手順を返すこと", async () => {
    // Arrange
    await list("b", "キャンプ用のステンレスケトル", "本");

    // Act
    const result = await call("a", "search_items", { query: "camp kettle" });

    // Assert
    expect(result).toMatchObject({
      items: [],
      nextOffset: null,
      hint: expect.stringContaining("カタカナ"),
    });
  });

  it("他の利用者の公開中の品がない時、検索の空の結果にその旨を返すこと", async () => {
    // Act
    const result = await call("a", "search_items", { query: "ケトル" });

    // Assert
    expect(result).toMatchObject({
      items: [],
      hint: expect.stringContaining("公開中の品はありません"),
    });
  });

  it("公開中の品のどれにも一致しない英語の希望を設定した時、該当する希望だけを警告に含めること", async () => {
    // Arrange
    await list("b", "双眼鏡", "時計");
    const itemId = await register("a", { description: "文庫本", tags: ["本"] });

    // Act
    const result = await call("a", "set_conditions", {
      itemId,
      alternatives: [["camera"], ["双眼鏡"]],
    });

    // Assert
    expect(result).toMatchObject({
      status: "listed",
      warnings: [{ code: "no_matching_listings", alternatives: [["camera"]] }],
    });
  });

  it("希望がすべて公開中の品に一致する時、登録結果に警告を含めないこと", async () => {
    // Arrange
    await list("b", "双眼鏡", "時計");

    // Act
    const result = await publish("a", {
      videoAnalysis: book,
      searchable: true,
      alternatives: [["双眼鏡"]],
    });

    // Assert
    expect(result).toMatchObject({ status: "listed" });
    expect(result).not.toHaveProperty("warnings");
  });

  it("交換が成立し得る品がない時、交換相手の候補にタグの表記を見直す手順を返すこと", async () => {
    // Arrange
    const itemId = await list("a", "book", "双眼鏡");
    await list("b", "双眼鏡", "本");

    // Act
    const result = await call("a", "find_exchange_candidates", { itemId });

    // Assert
    expect(result).toMatchObject({ candidates: [], hint: expect.stringContaining("表記") });
  });
});
