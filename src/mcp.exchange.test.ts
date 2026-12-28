import { describe, expect, it } from "vite-plus/test";
import { rejected, setupMcp } from "../tests/mcp.ts";
import { handover } from "../web/handover.ts";

const { call, list, match, vote } = setupMcp();

async function matched() {
  const itemId = await list("a", "本");
  const id = await match("a", itemId, "b", await list("b", "時計"));
  return { itemId, id };
}

describe("マッチと返事", () => {
  it("お互いに「ほしい」に入れた時、すぐ双方の一覧にマッチが出て、2人目の「交換する」で成立すること", async () => {
    const { id } = await matched();

    const mine = await call("a", "list_proposals");
    const theirs = await call("b", "list_proposals");
    const first = await vote("a", id);
    const invited = await call("b", "list_proposals");
    const last = await vote("b", id);

    expect(mine).toMatchObject({
      proposals: [
        {
          id,
          status: "本人の返事待ち（相手もまだ決めていない）",
          give: { description: "本" },
          receive: { description: "時計" },
        },
      ],
    });
    expect(theirs).toMatchObject({
      proposals: [{ id, give: { description: "時計" }, receive: { description: "本" } }],
    });
    expect(first).toMatchObject({ status: "相手の返事待ち" });
    expect(invited).toMatchObject({
      proposals: [{ id, status: "本人の返事待ち（相手は「交換する」と決めた）" }],
    });
    expect(last).toMatchObject({ status: "交換成立" });
    expect(await call("a", "list_items")).toMatchObject({ items: [{ status: "交換済み" }] });
    expect(await call("a", "list_proposals")).toMatchObject({
      proposals: [{ status: "交換成立", receive: { url: expect.any(String) } }],
    });
  });

  it.each([
    {
      name: "マッチの一覧",
      tool: "list_proposals",
      args: {},
      answer: { proposals: [{ handover }] },
    },
    {
      name: "品の検索",
      tool: "search_items",
      args: { query: "時計" },
      answer: { unansweredMatches: [{ handover }] },
    },
  ])(
    "返事をする前のマッチを $name で受け取った時、受け渡しができるかも分かること",
    async ({ tool, args, answer }) => {
      await matched();

      const received = await call("a", tool, args);

      expect(received).toMatchObject(answer);
    },
  );

  it("一人が「交換しない」と返事をした時、どちらの返事かが双方に分かり、返事を変えられず、「ほしい」に入れ直してもマッチしないこと", async () => {
    const itemId = await list("a", "本");
    const targetId = await list("b", "時計");
    const id = await match("a", itemId, "b", targetId);
    await vote("a", id);

    const change = await call("a", "respond_to_proposal", { proposalId: id, decision: "decline" });
    const decline = await vote("b", id, "decline");
    await call("a", "remove_interest", { itemId, targetId });
    const again = await call("a", "register_interest", { itemId, targetId });

    expect(change).toEqual(rejected("返事済み"));
    expect(decline).toMatchObject({ status: "終了（「交換しない」と決めた）" });
    expect(again).toMatchObject({ proposalId: null });
    expect(await call("b", "list_proposals")).toMatchObject({
      proposals: [{ status: "終了（「交換しない」と決めた）" }],
    });
    expect(await call("a", "list_proposals")).toMatchObject({
      proposals: [{ status: "終了（相手が「交換しない」と決めた）" }],
    });
    expect(await call("a", "list_items")).toMatchObject({ items: [{ status: "公開中" }] });
  });

  it("同じマッチに2人が同時に「交換する」と返事をした時、返事を失わずに成立すること", async () => {
    const { id } = await matched();

    const results = await Promise.all(["a", "b"].map((user) => vote(user, id)));

    expect(results).not.toContainEqual({ rejected: expect.any(String) });
    expect(await call("a", "list_proposals")).toMatchObject({
      proposals: [{ status: "交換成立" }],
    });
  });

  it("同じ品の複数のマッチに同時に最後の返事が届いた時、一件だけ成立すること", async () => {
    const { itemId, id: b } = await matched();
    const c = await match("a", itemId, "c", await list("c", "靴"));
    await vote("a", b);
    await vote("a", c);

    const results = await Promise.all([vote("b", b), vote("c", c)]);

    expect(results).toContainEqual(expect.objectContaining({ status: "交換成立" }));
    expect(results).toContainEqual(rejected("返事ができるマッチが見つかりません"));
    expect(await call("a", "list_proposals")).toMatchObject({
      proposals: expect.arrayContaining([
        expect.objectContaining({ status: "終了（この交換は選べなくなった）" }),
      ]),
    });
  });

  it("相手が「交換する」と決めた後に自分の品を非公開にした時、マッチが終わり返事ができないこと", async () => {
    const { itemId, id } = await matched();
    await vote("b", id);

    await call("a", "set_visibility", { itemId, searchable: false });

    expect(await vote("a", id)).toEqual(rejected("返事ができるマッチが見つかりません"));
    expect(await call("b", "list_proposals")).toMatchObject({
      proposals: [{ status: "終了（この交換は選べなくなった）" }],
    });
  });
});

it("自分だけが「交換する」と決めた時、すぐ報告に反映され、自分と相手の返事待ちが区別されること", async () => {
  const { id } = await matched();
  await vote("a", id);

  const mine = await call("a", "matching_report");
  const theirs = await call("b", "matching_report");

  expect(mine).toMatchObject({
    report: {
      checkedAt: expect.any(Number),
      searching: 1,
      unpublished: 0,
      unanswered: 0,
      waiting: 1,
      exchanged: 0,
    },
  });
  expect(theirs).toMatchObject({ report: { unanswered: 1, waiting: 0 } });
});
