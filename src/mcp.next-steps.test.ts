import { array, object, optional, parse, string } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { origin } from "../tests/google.ts";
import { book, setupMcp } from "../tests/mcp.ts";

const { d1, call, list, register, like, match, vote, publish } = setupMcp();

const guided = object({
  nextSteps: array(
    object({
      message: string(),
      items: optional(array(object({ id: string(), swipeUrl: optional(string()) }))),
    }),
  ),
});
const stepsIn = (result: unknown) => parse(guided, result).nextSteps;
const guidedBy = {
  unregistered: "prepare_item",
  answering: "list_proposals",
  choosing: "swipeUrl",
  exhausted: "公開するのを待つ",
  waiting: "prepare_matching_updates",
  unpublished: "set_visibility",
};
const stagesIn = (result: unknown) =>
  stepsIn(result).map(({ message, items }) => [
    Object.entries(guidedBy).find(([, next]) => message.includes(next))?.[0],
    items?.map(({ id }) => id),
  ]);
const stagesOf = async (user: string) => stagesIn(await call(user, "list_items"));

describe("AIに返す、本人が次にすること", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["list_items", "list_interests", "list_proposals", "matching_report"])(
    "品が1つもない人が %s を呼んだ時、0件の集計を返さず、出品することを返すこと",
    async (tool) => {
      const result = await call("a", tool);

      expect(stepsIn(result)).toEqual([{ message: expect.stringContaining("prepare_item") }]);
      expect(result).not.toHaveProperty("report");
    },
  );

  it("公開して登録した直後で「ほしい」が0件の時、その品を選んだスワイプのURLを返すこと", async () => {
    await list("b", "時計");

    const result = await publish("a", book, { searchable: true });

    const { id } = parse(object({ id: string() }), result);
    expect(stepsIn(result)).toMatchObject([
      { items: [{ id, swipeUrl: `${origin}/items/swipe?item=${id}` }] },
    ]);
  });

  it("選べる品がない時、新しい品を待つことと、AIに定期確認を頼めることを返し、公開されたら選ぶことを返すこと", async () => {
    const itemId = await list("a", "本");

    const alone = await call("a", "list_items");
    await list("b", "時計");
    const joined = await stagesOf("a");

    expect(stagesIn(alone)).toEqual([["exhausted", [itemId]]]);
    expect(stepsIn(alone)).toMatchObject([
      { message: expect.stringMatching(/知らせは届きません.*prepare_matching_updates/su) },
    ]);
    expect(joined).toEqual([["choosing", [itemId]]]);
  });

  it("「ほしい」に入れて相手を待つ時、知らせが届かないことと、AIに定期確認を頼めることを返すこと", async () => {
    const itemId = await list("a", "本");
    const targetId = await list("b", "時計");

    const result = await call("a", "register_interest", { itemId, targetId });

    expect(stepsIn(result)).toMatchObject([
      {
        message: expect.stringMatching(/知らせは届きません.*prepare_matching_updates/su),
        items: [{ id: itemId }],
      },
    ]);
  });

  it("マッチした時は返事をすること、返事をした後は相手を待つことを返すこと", async () => {
    const itemId = await list("a", "本");
    const id = await match("a", itemId, "b", await list("b", "時計"));

    const matched = await call("a", "list_proposals");
    const answered = await vote("a", id);

    expect(stagesIn(matched)).toEqual([["answering", [itemId]]]);
    expect(stagesIn(answered)).toEqual([["waiting", [itemId]]]);
  });

  it("品ごとに段階が違う時、本人の返事が要るものから順に、段階ごとに品をまとめて返すこと", async () => {
    const hidden = await register("a", { description: "鞄", tags: ["鞄"] });
    const waiting = await list("a", "本");
    const choosing = [await list("a", "靴"), await list("a", "傘")];
    const answering = await list("a", "皿");
    const theirs = await list("b", "時計");
    await like("a", waiting, theirs);
    await match("a", answering, "b", theirs);

    const stages = await stagesOf("a");

    expect(stages).toEqual([
      ["answering", [answering]],
      ["choosing", expect.arrayContaining(choosing)],
      ["waiting", [waiting]],
      ["unpublished", [hidden]],
    ]);
  });

  it.each([
    {
      reason: "マッチを断られた",
      end: (_: string, id: string | undefined) => vote("b", id, "decline"),
    },
    {
      reason: "相手が品を非公開にした",
      end: (targetId: string) =>
        call("b", "set_visibility", { itemId: targetId, searchable: false }),
    },
  ])(
    "ただ1つの「ほしい」が $reason 時、ほかに選べる品があれば、待たせずに選び直すことを返すこと",
    async ({ end }) => {
      const itemId = await list("a", "本");
      const targetId = await list("b", "時計");
      await list("b", "靴");
      await end(targetId, await match("a", itemId, "b", targetId));

      const stages = await stagesOf("a");

      expect(stages).toEqual([["choosing", [itemId]]]);
    },
  );

  it("断られた品のほかに選べる品がない時、その品では待つこと、断られていない品では選ぶことを返すこと", async () => {
    const declined = await list("a", "本");
    const other = await list("a", "靴");
    await vote("b", await match("a", declined, "b", await list("b", "時計")), "decline");

    const stages = await stagesOf("a");

    expect(stages).toEqual([
      ["choosing", [other]],
      ["exhausted", [declined]],
    ]);
  });

  it("ただ1つの「ほしい」を外した時は選ぶこと、ただ1つの品を削除した時は出品することを返すこと", async () => {
    const itemId = await list("a", "本");
    const targetId = await list("b", "時計");
    await like("a", itemId, targetId);

    const withdrawn = await call("a", "remove_interest", { itemId, targetId });
    const removed = await call("a", "remove_item", { itemId });

    expect(stagesIn(withdrawn)).toEqual([["choosing", [itemId]]]);
    expect(stagesIn(removed)).toEqual([["unregistered", undefined]]);
  });

  it("返事を保存した後に次の手順を調べられない時、失敗とせず、返事の結果を返すこと", async () => {
    const id = await match("a", await list("a", "本"), "b", await list("b", "時計"));
    await d1.db.prepare("ALTER TABLE interests RENAME TO broken_interests").run();
    vi.spyOn(console, "error").mockImplementation(() => {});

    const answered = await vote("a", id);

    expect(answered).toEqual({ status: "相手の返事待ち" });
  });

  it("持っていた品がすべて交換済みになった時、次に渡す品の出品を返すこと", async () => {
    const id = await match("a", await list("a", "本"), "b", await list("b", "時計"));
    await vote("a", id);

    const settled = await vote("b", id);

    expect(stagesIn(settled)).toEqual([["unregistered", undefined]]);
  });
});
