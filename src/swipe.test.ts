import { array, boolean, nullable, object, parse, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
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

type State = "listed" | "private" | "draft" | "exchanged";
async function add(owner: string, tag: string, wants: string, state: State = "listed") {
  const id = crypto.randomUUID();
  await d1.db
    .prepare(
      "INSERT INTO items(id,owner,title,tags,criteria,search_text,exchanged) VALUES (?,?,?,?,?,?,?)",
    )
    .bind(
      id,
      owner,
      tag,
      JSON.stringify([tag]),
      state === "draft" ? null : JSON.stringify([[wants]]),
      state === "listed" || state === "exchanged" ? tag : null,
      state === "exchanged" ? 1 : 0,
    )
    .run();
  return id;
}

describe("スワイプ画面", () => {
  it("ログインしていない時、画面はログインを求め、APIは401を返すこと", async () => {
    // Arrange
    const paths = ["", "/deck?item=x"];

    // Act
    const [page, deck] = await Promise.all(
      paths.map(async (path) => app.request("/items/swipe" + path, {}, env())),
    );

    // Assert
    expect(await page?.text()).toContain("Googleでログイン");
    expect(deck?.status).toBe(401);
  });
  it("品の説明にHTMLが含まれる時、画面のスクリプトとして解釈されないこと", async () => {
    // Arrange
    const { owner, send } = await member();
    await add(owner, "</script><script>alert(1)</script>", "カメラ");

    // Act
    const response = await send("");

    // Assert
    expect(await response.text()).not.toContain("<script>alert");
    expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
  });
});

describe("カードに出る品", () => {
  it("公開状態の異なる品がある時、他人の公開中で未交換の品だけが出ること", async () => {
    // Arrange
    const { owner, deck } = await member();
    const mine = await add(owner, "本", "カメラ");
    await add(owner, "自分の別の品", "カメラ");
    const listed = await add("other", "公開中", "絵");
    await add("other", "非公開", "絵", "private");
    await add("other", "条件なし", "絵", "draft");
    await add("other", "交換済み", "絵", "exchanged");

    // Act
    const { cards } = await deck(mine);

    // Assert
    expect(cards).toEqual([listed]);
  });
  it("自分の品を希望している人がいる時、新着より先に、その人の品が出ること", async () => {
    // Arrange
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const byConditions = await add("other", "時計", "本");
    const byPick = await add(someone.owner, "カメラ", "靴");
    const newest = await add("other", "皿", "靴");
    await d1.db.prepare("UPDATE items SET created_at=1 WHERE id=?").bind(newest).run();
    await someone.like(byPick, mine);

    // Act
    const { cards } = await me.deck(mine);

    // Assert
    expect(cards).toEqual([byPick, byConditions, newest]);
  });
  it("他人の品を渡す品に指定した時、404を返すこと", async () => {
    // Arrange
    const { send } = await member();
    const theirs = await add("other", "カメラ", "本");

    // Act
    const response = await send("/deck?item=" + theirs);

    // Assert
    expect(response.status).toBe(404);
  });
});

describe("スワイプの記録", () => {
  it("相手も希望している品を右にスワイプした時、「ほしい」に入り、双方がその場でマッチすること", async () => {
    // Arrange
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");

    // Act
    const match = await me.like(mine, camera);

    // Assert
    expect(match).toEqual({ proposalId: expect.any(String) });
    expect(await me.deck(mine)).toMatchObject({ cards: [], likes: [camera] });
    for (const { token } of [me, someone]) {
      const response = await api(env(), token, "list_proposals", {});
      expect(await response.json()).toMatchObject([{ id: match?.proposalId, decision: null }]);
    }
  });
  it("相手が希望していない品を右にスワイプした時、「ほしい」に入るだけでマッチしないこと", async () => {
    // Arrange
    const { owner, like, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "時計");

    // Act
    const match = await like(mine, camera);

    // Assert
    expect(match).toBeNull();
    expect((await deck(mine)).likes).toEqual([camera]);
    expect((await d1.db.prepare("SELECT id FROM proposals").all()).results).toEqual([]);
  });
  it("左にスワイプした時、どの品を渡す時にも出なくなること", async () => {
    // Arrange
    const { owner, send, deck } = await member();
    const book = await add(owner, "本", "絵");
    const game = await add(owner, "ゲーム", "絵");
    const camera = await add("other", "カメラ", "本");

    // Act
    await send("/decisions", { itemId: book, targetId: camera, decision: "pass" });

    // Assert
    expect((await deck(book)).cards).toEqual([]);
    expect((await deck(game)).cards).toEqual([]);
  });
  it("見送った品がまだ交換できる時だけ、見直せると伝えること", async () => {
    // Arrange
    const { owner, send, deck } = await member();
    const book = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    const before = await deck(book);

    // Act
    await send("/decisions", { itemId: book, targetId: camera, decision: "pass" });
    const passed = await deck(book);
    await d1.db.prepare("UPDATE items SET exchanged=1 WHERE id=?").bind(camera).run();
    const exchanged = await deck(book);

    // Assert
    expect([before, passed, exchanged].map(({ hasPassed }) => hasPassed)).toEqual([
      false,
      true,
      false,
    ]);
  });
  it("「ほしい」に入れた品を左にスワイプし直した時、「ほしい」と、まだ返事のないマッチが消えること", async () => {
    // Arrange
    const me = await member();
    const mine = await add(me.owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    await me.like(mine, camera);

    // Act
    await me.send("/decisions", { itemId: mine, targetId: camera, decision: "pass" });

    // Assert
    expect(await me.deck(mine)).toMatchObject({ cards: [], likes: [] });
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "cancelled" }]);
  });
  it("どちらかが返事をした後に「ほしい」から外そうとした時、マッチも「ほしい」も残ること", async () => {
    // Arrange
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    const match = await me.like(mine, camera);
    await api(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "approve",
    });

    // Act
    const response = await me.send("/undo", { itemId: mine, targetId: camera, decision: "like" });

    // Assert
    expect(await response.json()).toEqual({ match });
    expect((await me.deck(mine)).likes).toEqual([camera]);
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "pending" }]);
  });
  it("相手がマッチを断った時、「ほしい」には終わったと出て、外してもカードに戻らないこと", async () => {
    // Arrange
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    const match = await me.like(mine, camera);
    await api(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "decline",
    });
    const read = () => me.send("/deck?item=" + mine);

    // Act
    const before = await read();
    await me.send("/undo", { itemId: mine, targetId: camera, decision: "like" });
    const after = await read();

    // Assert
    expect(await before.json()).toMatchObject({
      likes: [{ id: camera, proposalId: null, ended: true }],
    });
    expect(await after.json()).toMatchObject({ cards: [], likes: [] });
  });
  it("渡す品が交換済みになっていた時、相手の品の理由と区別して404を返すこと", async () => {
    // Arrange
    const { owner, send } = await member();
    const mine = await add(owner, "本", "絵", "exchanged");
    const camera = await add("other", "カメラ", "本");

    // Act
    const response = await send("/decisions", {
      itemId: mine,
      targetId: camera,
      decision: "like",
    });

    // Assert
    expect(response.status).toBe(404);
  });
  it.each(["like", "pass"])("%sを取り消した時、同じ品がまた出ること", async (decision) => {
    // Arrange
    const { owner, send, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    const choice = { itemId: mine, targetId: camera, decision };
    await send("/decisions", choice);

    // Act
    const response = await send("/undo", choice);

    // Assert
    expect(response.status).toBe(200);
    expect(await deck(mine)).toMatchObject({ cards: [camera], likes: [] });
  });
  it("見送った品をもう一度見る時、本人の見送りだけが消え、「ほしい」は残ること", async () => {
    // Arrange
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const theirs = await add(someone.owner, "皿", "絵");
    const [camera, clock] = [await add("other", "カメラ", "本"), await add("other", "時計", "絵")];
    await me.like(mine, camera);
    for (const [who, itemId] of [[me, mine] as const, [someone, theirs] as const]) {
      await who.send("/decisions", { itemId, targetId: clock, decision: "pass" });
    }

    // Act
    const response = await me.send("/reset", {});

    // Assert
    expect(response.status).toBe(204);
    const after = await me.deck(mine);
    expect(after.cards).toContain(clock);
    expect(after.likes).toEqual([camera]);
    expect((await someone.deck(theirs)).cards).not.toContain(clock);
  });
  it.each(["like", "pass"])(
    "相手の品が公開を終えていた時、%sを記録せず409と理由を返すこと",
    async (decision) => {
      // Arrange
      const { owner, send } = await member();
      const mine = await add(owner, "本", "絵");
      const gone = await add("other", "カメラ", "本", "private");

      // Act
      const response = await send("/decisions", { itemId: mine, targetId: gone, decision });

      // Assert
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: expect.any(String) });
    },
  );
  it("別のサイトから送られた時、403を返し記録しないこと", async () => {
    // Arrange
    const { owner, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");

    // Act
    const response = await app.request(
      origin + "/items/swipe/decisions",
      {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({ itemId: mine, targetId: camera, decision: "pass" }),
      },
      env(),
    );

    // Assert
    expect(response.status).toBe(403);
    expect((await deck(mine)).cards).toEqual([camera]);
  });
  it("見送られた品を持ち主が削除する時、削除できること", async () => {
    // Arrange
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本", "絵");
    const camera = await add(someone.owner, "カメラ", "本");
    await me.send("/decisions", { itemId: mine, targetId: camera, decision: "pass" });

    // Act
    const response = await api(env(), someone.token, "remove_item", { itemId: camera });

    // Assert
    expect(response.status).toBe(200);
    expect((await me.deck(mine)).cards).toEqual([]);
  });
});
