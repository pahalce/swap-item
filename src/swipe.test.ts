import { array, boolean, nullable, object, parse, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import { storeItem } from "../tests/stored-item.ts";
import type { StoredState } from "../tests/stored-item.ts";
import { api } from "../tests/video.ts";
import app from "./index.ts";

const d1 = setupTestD1();
const { env, member: signUp } = setupMembers(d1);

async function member() {
  const connected = await signUp();
  const { cookie } = connected;
  const send = async (path: string, body?: object) =>
    app.request(
      origin + "/items/swipe" + path,
      body
        ? {
            method: "POST",
            headers: { cookie, origin, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : { headers: { cookie } },
      env(),
    );
  return {
    ...connected,
    send,
    async deck(itemId: string) {
      const card = object({ id: string() });
      const shape = object({ cards: array(card), hasPassed: boolean(), likes: array(card) });
      const deck = parse(shape, await (await send("/deck?item=" + itemId)).json());
      return {
        ...deck,
        cards: deck.cards.map(({ id }) => id),
        likes: deck.likes.map(({ id }) => id),
      };
    },
    async like(itemId: string, targetId: string) {
      const response = await send("/decisions", { itemId, targetId, decision: "like" });
      const shape = object({ match: nullable(object({ proposalId: string() })) });
      return parse(shape, await response.json()).match;
    },
  };
}

function add(owner: string, tag: string, wants: string, state: StoredState = "listed") {
  return storeItem(d1.db, { owner, title: tag, tags: [tag], wants, state });
}

describe("スワイプ画面", () => {
  it("ログインしていない時、画面はログインを求め、APIは401を返すこと", async () => {
    const paths = ["", "/deck?item=x"];

    const [page, deck] = await Promise.all(
      paths.map(async (path) => app.request("/items/swipe" + path, {}, env())),
    );

    expect(await page?.text()).toContain("Googleでログイン");
    expect(deck?.status).toBe(401);
  });
  it("品の説明にHTMLが含まれる時、画面のスクリプトとして解釈されないこと", async () => {
    const { owner, send } = await member();
    await add(owner, "</script><script>alert(1)</script>", "カメラ");

    const response = await send("");

    expect(await response.text()).not.toContain("<script>alert");
    expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
  });
});

describe("カードに出る品", () => {
  it("公開状態の異なる品がある時、他人の公開中で未交換の品だけが出ること", async () => {
    const { owner, deck } = await member();
    const mine = await add(owner, "本", "カメラ");
    await add(owner, "自分の別の品", "カメラ");
    const listed = await add("other", "公開中", "絵");
    await add("other", "非公開", "絵", "private");
    await add("other", "条件なし", "絵", "draft");
    await add("other", "交換済み", "絵", "exchanged");

    const { cards } = await deck(mine);

    expect(cards).toEqual([listed]);
  });
  it("自分の品を希望している人がいる時、新着より先に、その人の品が出ること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const byConditions = await add("other", "時計", "本");
    const byPick = await add(someone.owner, "カメラ", "靴");
    const newest = await add("other", "皿", "靴");
    await d1.db.prepare("UPDATE items SET created_at=1 WHERE id=?").bind(newest).run();
    await someone.like(byPick, mine);

    const { cards } = await me.deck(mine);

    expect(cards).toEqual([byPick, byConditions, newest]);
  });
  it("誰の希望にも合わない品だけがある時、新しい順に出ること", async () => {
    const { owner, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const unrelated = { owner: "other", tags: ["皿"], wants: "靴" };
    await storeItem(d1.db, { ...unrelated, id: "b", createdAt: 1 });
    await storeItem(d1.db, { ...unrelated, id: "a", createdAt: 2 });

    const { cards } = await deck(mine);

    expect(cards).toEqual(["a", "b"]);
  });
  it("他人の品を渡す品に指定した時、404を返すこと", async () => {
    const { send } = await member();
    const theirs = await add("other", "カメラ", "本");

    const response = await send("/deck?item=" + theirs);

    expect(response.status).toBe(404);
  });
});

describe("スワイプの記録", () => {
  it("相手も希望している品を右にスワイプした時、「ほしい」に入り、双方がその場でマッチすること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");

    const match = await me.like(mine, camera);

    expect(match).toEqual({ proposalId: expect.any(String) });
    expect(await me.deck(mine)).toMatchObject({ cards: [], likes: [camera] });
    for (const { token } of [me, someone]) {
      const response = await api(env(), token, "list_proposals", {});
      expect(await response.json()).toMatchObject([{ id: match?.proposalId, decision: null }]);
    }
  });
  it("相手が希望していない品を右にスワイプした時、「ほしい」に入るだけでマッチしないこと", async () => {
    const { owner, like, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "時計");

    const match = await like(mine, camera);

    expect(match).toBeNull();
    expect((await deck(mine)).likes).toEqual([camera]);
    expect((await d1.db.prepare("SELECT id FROM proposals").all()).results).toEqual([]);
  });
  it("左にスワイプした時、どの品を渡す時にも出なくなること", async () => {
    const { owner, send, deck } = await member();
    const book = await add(owner, "本", "絵");
    const game = await add(owner, "ゲーム", "絵");
    const camera = await add("other", "カメラ", "本");

    await send("/decisions", { itemId: book, targetId: camera, decision: "pass" });

    expect((await deck(book)).cards).toEqual([]);
    expect((await deck(game)).cards).toEqual([]);
  });
  it("見送った品がまだ交換できる時だけ、見直せると伝えること", async () => {
    const { owner, send, deck } = await member();
    const book = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    const before = await deck(book);

    await send("/decisions", { itemId: book, targetId: camera, decision: "pass" });
    const passed = await deck(book);
    await d1.db.prepare("UPDATE items SET exchanged=1 WHERE id=?").bind(camera).run();
    const exchanged = await deck(book);

    expect([before, passed, exchanged].map(({ hasPassed }) => hasPassed)).toEqual([
      false,
      true,
      false,
    ]);
  });
  it("「ほしい」に入れた品を左にスワイプし直した時、「ほしい」と、まだ返事のないマッチが消えること", async () => {
    const me = await member();
    const mine = await add(me.owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    await me.like(mine, camera);

    const response = await me.send("/decisions", {
      itemId: mine,
      targetId: camera,
      decision: "pass",
    });

    expect(await response.json()).toEqual({ match: null });
    expect(await me.deck(mine)).toMatchObject({ cards: [], likes: [] });
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "cancelled" }]);
  });
  it("どちらかが返事をした後に「ほしい」から外そうとした時、マッチも「ほしい」も残ること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    const match = await me.like(mine, camera);
    await api(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "approve",
    });

    const response = await me.send("/undo", { itemId: mine, targetId: camera, decision: "like" });

    expect(await response.json()).toEqual({ match });
    expect((await me.deck(mine)).likes).toEqual([camera]);
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "pending" }]);
  });
  it("どちらかが返事をした後に見送った時、マッチも「ほしい」も残り、残ったマッチを返すこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    const match = await me.like(mine, camera);
    await api(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "approve",
    });

    const response = await me.send("/decisions", {
      itemId: mine,
      targetId: camera,
      decision: "pass",
    });

    expect(await response.json()).toEqual({ match });
    expect(await me.deck(mine)).toMatchObject({ cards: [], likes: [camera] });
  });
  it("相手がマッチを断った時、「ほしい」には終わったと出て、外してもカードに戻らないこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    const match = await me.like(mine, camera);
    await api(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "decline",
    });
    const read = () => me.send("/deck?item=" + mine);

    const before = await read();
    await me.send("/undo", { itemId: mine, targetId: camera, decision: "like" });
    const after = await read();

    expect(await before.json()).toMatchObject({
      likes: [{ id: camera, proposalId: null, ended: true }],
    });
    expect(await after.json()).toMatchObject({ cards: [], likes: [] });
  });
  it("別の品とマッチできる時、選んだ品がマッチしなければマッチしたと伝えないこと", async () => {
    const { owner, like } = await member();
    const mine = await add(owner, "本", "カメラ");
    await add("other", "カメラ", "本");
    const clock = await add("other", "時計", "絵");

    const match = await like(mine, clock);

    expect(match).toBeNull();
  });
  it("断られた相手をもう一度「ほしい」に入れた時、マッチしたと伝えないこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "カメラ");
    const camera = await add(someone.owner, "カメラ", "本");
    const match = await me.like(mine, camera);
    await api(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "decline",
    });

    const again = await me.like(mine, camera);

    expect(match).not.toBeNull();
    expect(again).toBeNull();
  });
  it("条件どうしが合ってマッチした品を「ほしい」から外した時、マッチは残ること", async () => {
    const me = await member();
    const mine = await add(me.owner, "本", "カメラ");
    const camera = await add("other", "カメラ", "本");
    const match = await me.like(mine, camera);

    const response = await me.send("/undo", { itemId: mine, targetId: camera, decision: "like" });

    expect(await response.json()).toEqual({ match });
    expect((await me.deck(mine)).likes).toEqual([]);
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "pending" }]);
  });
  it("相手の条件変更でマッチが終わった時、終わったと出て、入れ直すと消えること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    const choice = { itemId: mine, targetId: camera, decision: "like" };
    await me.like(mine, camera);
    await api(env(), someone.token, "set_conditions", { itemId: camera, alternatives: [["靴"]] });
    const read = async () => (await me.send("/deck?item=" + mine)).json();

    const ended = await read();
    await me.send("/undo", choice);
    await me.like(mine, camera);
    const again = await read();

    expect(ended).toMatchObject({ likes: [{ id: camera, ended: true }] });
    expect(again).toMatchObject({ likes: [{ id: camera, ended: false }] });
  });
  it("「ほしい」に入れた品が非公開になった時、再び公開されても「ほしい」に戻らないこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "靴");
    await me.like(mine, camera);

    for (const searchable of [false, true]) {
      await api(env(), someone.token, "set_conditions", {
        itemId: camera,
        alternatives: [["靴"]],
        searchable,
      });
    }

    expect(await me.deck(mine)).toMatchObject({ cards: [camera], likes: [] });
  });
  it("複数の品を「ほしい」に入れた時、後に入れた品から並ぶこと", async () => {
    const { owner, like, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const [camera, clock] = [await add("other", "カメラ", "靴"), await add("other", "時計", "靴")];
    await like(mine, camera);
    await like(mine, clock);

    const { likes } = await deck(mine);

    expect(likes).toEqual([clock, camera]);
  });
  it("他人だけが見送っている時、見直せると伝えないこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const theirs = await add(someone.owner, "皿", "絵");
    const clock = await add("other", "時計", "絵");
    await someone.send("/decisions", { itemId: theirs, targetId: clock, decision: "pass" });

    const { hasPassed } = await me.deck(mine);

    expect(hasPassed).toBe(false);
  });
  it("渡す品が交換済みになっていた時、相手の品の理由と区別して404を返すこと", async () => {
    const { owner, send } = await member();
    const mine = await add(owner, "本", "絵", "exchanged");
    const camera = await add("other", "カメラ", "本");

    const response = await send("/decisions", {
      itemId: mine,
      targetId: camera,
      decision: "like",
    });

    expect(response.status).toBe(404);
  });
  it.each(["like", "pass"])("%sを取り消した時、同じ品がまた出ること", async (decision) => {
    const { owner, send, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    const choice = { itemId: mine, targetId: camera, decision };
    await send("/decisions", choice);

    const response = await send("/undo", choice);

    expect(response.status).toBe(200);
    expect(await deck(mine)).toMatchObject({ cards: [camera], likes: [] });
  });
  it("見送った品をもう一度見る時、本人の見送りだけが消え、「ほしい」は残ること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const theirs = await add(someone.owner, "皿", "絵");
    const [camera, clock] = [await add("other", "カメラ", "本"), await add("other", "時計", "絵")];
    await me.like(mine, camera);
    for (const [who, itemId] of [[me, mine] as const, [someone, theirs] as const]) {
      await who.send("/decisions", { itemId, targetId: clock, decision: "pass" });
    }

    const response = await me.send("/reset", {});

    expect(response.status).toBe(204);
    const after = await me.deck(mine);
    expect(after.cards).toContain(clock);
    expect(after.likes).toEqual([camera]);
    expect((await someone.deck(theirs)).cards).not.toContain(clock);
  });
  it.each(["like", "pass"])(
    "相手の品が公開を終えていた時、%sを記録せず409と理由を返すこと",
    async (decision) => {
      const { owner, send } = await member();
      const mine = await add(owner, "本", "絵");
      const gone = await add("other", "カメラ", "本", "private");

      const response = await send("/decisions", { itemId: mine, targetId: gone, decision });

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: expect.any(String) });
    },
  );
  it("別のサイトから送られた時、403を返し記録しないこと", async () => {
    const { owner, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");

    const response = await app.request(
      origin + "/items/swipe/decisions",
      {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({ itemId: mine, targetId: camera, decision: "pass" }),
      },
      env(),
    );

    expect(response.status).toBe(403);
    expect((await deck(mine)).cards).toEqual([camera]);
  });
  it("見送られた品を持ち主が削除する時、削除できること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    await me.send("/decisions", { itemId: mine, targetId: camera, decision: "pass" });

    const response = await api(env(), someone.token, "remove_item", { itemId: camera });

    expect(response.status).toBe(200);
    expect((await me.deck(mine)).cards).toEqual([]);
  });
});
