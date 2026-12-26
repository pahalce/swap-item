import { describe, expect, it } from "vite-plus/test";

import { rejected, setupMcp } from "../tests/mcp.ts";

const { call, list, register, like, match, vote } = setupMcp();

describe("AIの商品検索と「ほしい」", () => {
  it("自然文で検索した時、語句が一致した品と検索に依存しない未回答提案を分けて返すこと", async () => {
    await match("a", await list("a", "本"), "b", await list("b", "時計"));
    const id = await list("c", "キャンプ用ケトル");

    const result = await call("a", "search_items", { query: "キャンプで使えるケトルを探して" });

    expect(result).toMatchObject({
      items: [{ id, description: "キャンプ用ケトル" }],
      recommendations: [{ status: "pending", decision: null, receive: { description: "時計" } }],
    });
  });

  it("キーワードと必須タグを併用した時、公開中の他人の品の検索用情報だけが返ること", async () => {
    const description = "軽いＡＢＣテント";
    const tags = ["キャンプ", "美品"];
    const tent = { title: "テント", description, tags };
    const id = await register("b", { ...tent, searchable: true });
    await register("a", { ...tent, searchable: true });
    await register("c", tent);
    await register("d", { ...tent, tags: ["キャンプ"], searchable: true });

    const result = await call("a", "search_items", { keywords: ["abc", "バーナー"], tags });

    expect(result).toEqual({
      items: [{ id, title: "テント", description, tags }],
      nextOffset: null,
      recommendations: [],
    });
  });

  it("タグ検索をページ分けした時、未交換の品を重複なく取得できること", async () => {
    const ids = [await list("b", "ＣＤ"), await list("c", "ＣＤ")].sort();

    const first = await call("a", "search_items", { tags: ["cd"], limit: 1 });
    const second = await call("a", "search_items", { tags: ["cd"], limit: 1, offset: 1 });

    expect(first).toMatchObject({ items: [{ id: ids[0] }], nextOffset: 1 });
    expect(second).toMatchObject({ items: [{ id: ids[1] }], nextOffset: null });
  });

  it("自分の品をほしい人の品を「ほしい」に入れた時、すぐ提案し、2人の承認後は検索対象から外すこと", async () => {
    const itemId = await list("a", "本");
    const targetId = await list("b", "バーナー");
    await like("b", targetId, itemId);
    const before = await call("a", "list_proposals");

    const id = await like("a", itemId, targetId);
    const again = await like("a", itemId, targetId);
    const interests = await call("a", "list_interests");
    const proposals = await call("a", "list_proposals");
    await vote("a", id);
    const afterVote = await call("a", "search_items", { tags: ["バーナー"] });
    const last = await vote("b", id);

    expect(before).toEqual([]);
    expect(again).toBe(id);
    expect(interests).toMatchObject([{ itemId, targetId }]);
    expect(proposals).toMatchObject([{ id, decision: null, receive: { id: targetId } }]);
    expect(afterVote).toMatchObject({ recommendations: [] });
    expect(last).toEqual({ status: "accepted" });
    expect(await call("a", "search_items", { tags: ["バーナー"] })).toMatchObject({ items: [] });
  });

  it("お互いに相手の品を「ほしい」に追加した時だけ、提案が届くこと", async () => {
    const mine = await list("a", "本");
    const theirs = await list("b", "靴");

    const first = await call("a", "register_interest", { itemId: mine, targetId: theirs });
    const waiting = await call("b", "list_proposals");
    const second = await call("b", "register_interest", { itemId: theirs, targetId: mine });

    expect(first).toMatchObject({ proposalId: null });
    expect(waiting).toEqual([]);
    expect(second).toMatchObject({ proposalId: expect.any(String) });
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "pending" }]);
  });

  it.each(["解除", "非公開"])(
    "「ほしい」を%sにした時、その品との提案だけを無効にすること",
    async (action) => {
      const itemId = await list("a", "本");
      const targetId = await list("b", "靴");
      await match("a", itemId, "b", targetId);
      const kept = await list("c", "時計");
      await match("a", itemId, "c", kept);
      const before = await call("b", "list_proposals");

      if (action === "解除") {
        await call("a", "remove_interest", { itemId, targetId });
      } else {
        await call("b", "set_visibility", { itemId: targetId, searchable: false });
      }

      expect(before).toMatchObject([{ status: "pending" }]);
      expect(await call("b", "list_proposals")).toMatchObject([{ status: "cancelled" }]);
      expect(await call("c", "list_proposals")).toMatchObject([{ status: "pending" }]);
      expect(await call("a", "list_interests")).toMatchObject([{ targetId: kept }]);
    },
  );

  it("他人の品を操作したり本人の品や非公開品を指定した時、「ほしい」に入れられないこと", async () => {
    const itemId = await list("a", "本");
    const targetId = await list("b", "時計");
    const mine = await list("a", "靴");

    const foreign = await call("c", "register_interest", { itemId, targetId });
    const self = await call("a", "register_interest", { itemId, targetId: mine });
    await call("b", "set_visibility", { itemId: targetId, searchable: false });
    const hidden = await call("a", "register_interest", { itemId, targetId });

    expect([foreign, self, hidden]).toEqual(Array(3).fill(rejected("「ほしい」に入れられません")));
  });
});

describe("検索結果がない時の案内", () => {
  it("英語の語句で検索して一致しない時、空の結果と日本語に言い換える手順を返すこと", async () => {
    await list("b", "キャンプ用のステンレスケトル");

    const result = await call("a", "search_items", { query: "camp kettle" });

    expect(result).toMatchObject({
      items: [],
      nextOffset: null,
      hint: expect.stringContaining("カタカナ"),
    });
  });

  it("他の利用者の公開中の品がない時、検索の空の結果にその旨を返すこと", async () => {
    const result = await call("a", "search_items", { query: "ケトル" });

    expect(result).toMatchObject({
      items: [],
      hint: expect.stringContaining("公開中の品はありません"),
    });
  });
});
