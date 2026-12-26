import { object, parse, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";

import { rejected, setupMcp } from "../tests/mcp.ts";

const { d1, call, message, publish, list, proposal, vote } = setupMcp();

describe("交換の提案と回答", () => {
  it("2人の希望が合った時、すぐ双方に理由付きで提案し、2人目の承認で成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");

    // Act
    const info = await call("a", "list_proposals");
    const id = await proposal("b");
    const first = await vote("a", id);
    const last = await vote("b", id);

    // Assert
    expect(info).toMatchObject([
      {
        id,
        size: 2,
        give: { description: "本" },
        receive: { description: "時計", videoUrl: expect.stringContaining("/items/watch/") },
        reason: expect.stringContaining("時計"),
      },
    ]);
    expect(first).toEqual({ status: "pending" });
    expect(last).toEqual({ status: "accepted" });
    expect(await call("a", "list_items")).toMatchObject([{ exchanged: true }]);
  });

  it("3人の希望が一巡するだけの時、提案しないこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "靴");

    // Act
    await list("c", "靴", "本");

    // Assert
    expect(await call("a", "list_proposals")).toEqual([]);
  });

  it("一人が辞退した時、回答を上書きできず、同じ条件を設定し直しても提案が再び届かないこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    const id = await proposal("a");
    await vote("a", id);

    // Act
    const change = await message("respond_to_proposal", { proposalId: id, decision: "decline" });
    const decline = await vote("b", id, "decline");
    await call("a", "set_conditions", { itemId, alternatives: [["時計"]] });

    // Assert
    expect(change).toEqual({ status: 400, message: expect.stringContaining("返事済み") });
    expect(decline).toEqual({ status: "declined" });
    expect(await call("b", "list_proposals")).toMatchObject([
      { status: "declined", decision: "decline" },
    ]);
    expect(await call("a", "list_items")).toMatchObject([{ exchanged: false }]);
  });

  it("同じ提案に全員が同時に承認した時、回答を失わずに成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    const id = await proposal("a");

    // Act
    const results = await Promise.all(["a", "b"].map((user) => vote(user, id)));

    // Assert
    expect(results).not.toContainEqual({ rejected: expect.any(String) });
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "accepted" }]);
  });

  it("同じ品の複数の提案に同時に最終承認が届いた時、一件だけ成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    await list("c", "時計", "本");
    const b = await proposal("b");
    const c = await proposal("c");
    await vote("a", b);
    await vote("a", c);

    // Act
    const results = await Promise.all([vote("b", b), vote("c", c)]);

    // Assert
    expect(results).toContainEqual({ status: "accepted" });
    expect(results).toContainEqual(rejected("返事のできるマッチがありません"));
    expect(await call("a", "list_proposals")).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: "cancelled" })]),
    );
  });

  it("希望条件を変更した時、以前の提案が無効になり新しい条件だけで照合すること", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    const id = await proposal("a");
    await vote("b", id);

    // Act
    await call("a", "set_conditions", { itemId, alternatives: [["時計", "美品"], ["靴"]] });

    // Assert
    expect(await vote("a", id)).toEqual(rejected("返事のできるマッチがありません"));
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "cancelled" }]);
  });

  it("動画から抽出した品が希望の第二候補に一致する時、正規化したタグで照合されること", async () => {
    // Arrange
    const { id } = parse(
      object({ id: string() }),
      await publish("a", {
        videoAnalysis: { title: "CD", description: "ケース付き", tags: ["ＣＤ", "美品"] },
      }),
    );
    await call("a", "set_conditions", { itemId: id, alternatives: [["本"]] });
    const itemId = await list("b", "本", "時計");

    // Act
    await call("b", "set_conditions", { itemId, alternatives: [["時計"], ["cd", "美品"]] });

    // Assert
    expect(await call("b", "list_proposals")).toMatchObject([
      { size: 2, receive: { title: "CD", photo: null } },
    ]);
  });

  it("自分の品どうしの希望が合う時、提案しないこと", async () => {
    // Arrange
    await list("a", "本", "時計");

    // Act
    await list("a", "時計", "本");

    // Assert
    expect(await call("a", "list_proposals")).toEqual([]);
  });
});

it("提案に自分だけが承認した時、すぐ報告に反映され、自分と相手の回答待ちが区別されること", async () => {
  // Arrange
  await list("a", "本", "洗濯機");
  await list("b", "洗濯機", "本");
  await vote("a", await proposal("a"));

  // Act
  const mine = await call("a", "matching_report");
  const theirs = await call("b", "matching_report");

  // Assert
  expect(mine).toEqual({
    report: {
      checkedAt: expect.any(Number),
      searching: 1,
      drafts: 0,
      unanswered: 0,
      waiting: 1,
      exchanged: 0,
    },
  });
  expect(theirs).toMatchObject({ report: { unanswered: 1, waiting: 0 } });
});

it("一致したタグを保存する前に作られた提案がある時、当時の理由をそのまま表示すること", async () => {
  // Arrange
  await list("a", "本", "時計");
  await list("b", "時計", "本");
  await d1.db.prepare("UPDATE participants SET matched_tags=NULL, reason='以前の形式の理由'").run();

  // Act
  const offers = await call("a", "list_proposals");

  // Assert
  expect(offers).toMatchObject([{ reason: "以前の形式の理由" }]);
});
