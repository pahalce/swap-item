import { parse } from "valibot";
import { describe, expect, it, vi } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { googleEnv } from "../tests/fake-google.ts";
import { origin, setupGoogle } from "../tests/google.ts";
import app from "../tests/app.ts";
import { createApp } from "./app.ts";
import { storeItem } from "../tests/stored-item.ts";
import type { StoredState } from "../tests/stored-item.ts";
import { itemIdInput } from "./modules/item/domain.ts";
import { ownerId } from "./modules/shared/domain.ts";
import { matchesData } from "../web/contract.ts";
import { RequestError } from "../web/request-error.ts";
import { services } from "./composition.ts";

const d1 = setupTestD1();
const google = setupGoogle();
const env = () => ({ DB: d1.db, PHOTOS: d1.photos, ...googleEnv });

async function member(name: string) {
  const cookie = await google.signIn(env(), name);
  const stored = await d1.db
    .prepare("SELECT owner FROM accounts WHERE subject=?")
    .bind(name)
    .first("owner");
  const owner = parse(ownerId, stored);
  const open = async (path: string) =>
    app.request(origin + path, { headers: { Cookie: cookie } }, env());
  return {
    add(title: string, state: StoredState = "listed") {
      const id = crypto.randomUUID();
      const photo = "/items/photos/" + id;
      const video = "/items/videos/" + id;
      return storeItem(d1.db, { id, owner, title, photo, video, tags: [title], state });
    },
    async like(give: string, target: string) {
      const pair = { itemId: parse(itemIdInput, give), targetId: parse(itemIdInput, target) };
      const result = await services(d1.db, d1.photos).agent(owner).registerInterest(pair);
      return (result.ok && result.value.proposalId) || "";
    },
    open,
    page: async (path: string) => (await open(path)).text(),
    matches: async () => parse(matchesData, await (await open("/items/proposals.json")).json()),
    answer: (id: string, decision: string, { from = origin, accept = "text/html" } = {}) =>
      app.request(
        `${origin}/items/proposals/${id}/answer`,
        {
          method: "POST",
          headers: { Cookie: cookie, Origin: from, Accept: accept },
          body: new URLSearchParams({ decision }),
        },
        env(),
      ),
  };
}

async function matched() {
  const [taro, hanako] = await Promise.all([member("taro"), member("hanako")]);
  const book = await taro.add("本");
  const watch = await hanako.add("時計");
  await taro.like(book, watch);
  const id = await hanako.like(watch, book);
  return { taro, hanako, book, watch, id, path: "/items/proposals/" + id };
}

describe("マッチの情報", () => {
  it("マッチした時、どの画面からも自分が決める件数が分かり、2つの品と未回答であることが届くこと", async () => {
    const { taro, id, book, watch } = await matched();

    const [home, mine, { offers }] = await Promise.all([
      taro.page("/items"),
      taro.page("/items/mine"),
      taro.matches(),
    ]);

    expect(home).toContain("あなたが決めるマッチ1件");
    expect(mine).toContain("あなたが決めるマッチ1件");
    expect(offers).toMatchObject([
      {
        id,
        status: "pending",
        decision: null,
        approvals: 0,
        give: { id: book },
        receive: { id: watch },
      },
    ]);
  });

  it("2人とも「交換する」と決めた時、1人目は待ち、2人目の後は両方で成立すること", async () => {
    const { taro, hanako, id, path } = await matched();

    const first = await taro.answer(id, "approve");
    const [waiting, invited] = await Promise.all([taro.matches(), hanako.matches()]);
    await hanako.answer(id, "approve");

    expect(first.headers.get("Location")).toBe(path);
    expect(waiting.offers).toMatchObject([
      { status: "pending", decision: "approve", approvals: 1 },
    ]);
    expect(invited.offers).toMatchObject([{ status: "pending", decision: null, approvals: 1 }]);
    expect((await taro.matches()).offers).toMatchObject([{ status: "accepted" }]);
    expect((await hanako.matches()).offers).toMatchObject([{ status: "accepted" }]);
    expect(await taro.page("/items/mine")).toContain("交換済み");
  });

  it("画面を開いたまま返事を送った時、返事をした後の状態がその応答で届くこと", async () => {
    const { taro, id } = await matched();

    const response = await taro.answer(id, "approve", { accept: "application/json" });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ offers: [{ id, decision: "approve" }] });
  });

  it("ログインが切れた後に返事を送った時、開いたままの画面には401を返し、フォームにはログイン画面へ進ませること", async () => {
    const { id, path } = await matched();
    const send = async (headers = {}) => {
      const body = new URLSearchParams({ decision: "approve" });
      return app.request(`${origin}${path}/answer`, { method: "POST", body, headers }, env());
    };

    const [fromScreen, fromForm] = await Promise.all([
      send({ Accept: "application/json" }),
      send(),
    ]);

    expect(fromScreen.status).toBe(401);
    expect(fromForm.headers.get("Location")).toBe("/items/proposals/" + id);
  });

  it("相手がやめた時、終わったことが届き、相手の品の写真と動画は届かなくなること", async () => {
    const { taro, hanako, id, watch } = await matched();
    const before = await taro.matches();

    await hanako.answer(id, "decline");

    expect(before.offers).toMatchObject([{ receive: { video: "/items/videos/" + watch } }]);
    expect((await taro.matches()).offers).toMatchObject([
      { status: "declined", decision: null, receive: { photo: null, video: null } },
    ]);
    expect((await hanako.matches()).offers).toMatchObject([
      { status: "declined", decision: "decline" },
    ]);
  });

  it("回答した後に別の返事を送った時、最初の返事が変わらないこと", async () => {
    const { taro, id, path } = await matched();
    await taro.answer(id, "approve");

    const response = await taro.answer(id, "decline");

    expect(response.headers.get("Location")).toBe(path);
    expect((await taro.matches()).offers).toMatchObject([
      { status: "pending", decision: "approve" },
    ]);
  });

  it("関係のない人がURLを開いたり返事を送ったりした時、内容が届かずマッチも変わらないこと", async () => {
    const { taro, id, path } = await matched();
    const stranger = await member("stranger");

    const response = await stranger.open(path);
    await stranger.answer(id, "decline");

    expect(response.status).toBe(404);
    expect((await stranger.matches()).offers).toEqual([]);
    expect((await taro.matches()).offers).toMatchObject([{ status: "pending", decision: null }]);
  });

  it.each([
    {
      name: "外部サイトから送った",
      decision: "approve",
      from: "https://evil.example",
      status: 403,
    },
    { name: "決められた値ではない", decision: "maybe", from: origin, status: 400 },
  ])("返事が$name時、マッチが変わらないこと", async ({ decision, from, status }) => {
    const { taro, id } = await matched();

    const response = await taro.answer(id, decision, { from });

    expect(response.status).toBe(status);
    expect((await taro.matches()).offers).toMatchObject([{ status: "pending", decision: null }]);
  });

  it("同じ品の別の交換が成立した時、残りのマッチが終わったと届くこと", async () => {
    const { taro, hanako, book, id } = await matched();
    const jiro = await member("jiro");
    const bag = await jiro.add("鞄");
    await jiro.like(bag, book);
    const rival = await taro.like(book, bag);

    await taro.answer(id, "approve");
    await hanako.answer(id, "approve");

    const { offers } = await taro.matches();
    expect(Object.fromEntries(offers.map((offer) => [offer.id, offer.status]))).toEqual({
      [id]: "accepted",
      [rival]: "cancelled",
    });
  });

  it.each([
    { name: "ない", state: null, stock: "none" },
    { name: "すべて非公開の", state: "private", stock: "unpublished" },
    { name: "公開されている", state: "listed", stock: "ready" },
  ] as const)(
    "渡す品が$name時、次にすることを選べるよう$stockと届くこと",
    async ({ state, stock }) => {
      const taro = await member("taro");
      if (state) {
        await taro.add("鞄", state);
      }

      expect(await taro.matches()).toEqual({ offers: [], stock });
    },
  );

  it("データベースが読めない時、画面には失敗とだけ伝わり、内部の理由が漏れないこと", async () => {
    const cookie = await google.signIn(env(), "taro");
    const logged = vi.spyOn(console, "error").mockReturnValue(undefined);
    const tellingFailure = createApp(async (_, { source }) =>
      source.matches().then(
        () => new Response("読めました"),
        (error: unknown) => new Response(String(error), { status: 500 }),
      ),
    );
    await d1.db.prepare("ALTER TABLE proposals RENAME TO unreadable").run();

    const response = await tellingFailure.request(
      origin + "/items/proposals/any",
      { headers: { Cookie: cookie } },
      env(),
    );

    expect(response.status).toBe(500);
    expect(await response.text()).toBe(String(new RequestError("offline")));
    expect(String(logged.mock.calls[0]?.[0])).toContain("no such table");
    logged.mockRestore();
  });

  it("ログインしていない時、マッチの情報が届かないこと", async () => {
    const response = await app.request(origin + "/items/proposals.json", {}, env());

    expect(response.status).toBe(401);
  });
});
