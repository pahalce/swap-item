import { array, boolean, nullable, number, object, parse, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { api } from "../tests/video.ts";
import { services } from "./composition.ts";
import app from "./index.ts";

const d1 = setupTestD1();
const origin = "https://localhost";
const env = () => ({ DB: d1.db, PHOTOS: d1.photos });

async function member() {
  const keys = await services(d1.db).onboarding.signUp();
  const response = await app.request(
    origin + "/items",
    { method: "POST", headers: { origin }, body: new URLSearchParams({ key: keys.muse }) },
    env(),
  );
  const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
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
    ...keys,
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
      const shape = object({ match: nullable(object({ participants: number() })) });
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
    expect(await page?.text()).toContain('name="key"');
    expect(deck?.status).toBe(401);
  });
  it("渡す品を選んだままログインし直した時、同じ品の画面へ戻ること", async () => {
    // Arrange
    const { muse } = await services(d1.db).onboarding.signUp();
    const path = "/items/swipe?item=abc";
    const page = await (await app.request(path, {}, env())).text();

    // Act
    const response = await app.request(
      origin + path,
      { method: "POST", headers: { origin }, body: new URLSearchParams({ key: muse }) },
      env(),
    );

    // Assert
    expect(page).toContain(`action="${path}"`);
    expect(response.headers.get("location")).toBe(path);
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
  it("相手も希望している品を右にスワイプした時、候補に入り2人の一致になること", async () => {
    // Arrange
    const { owner, like, deck } = await member();
    const mine = await add(owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");

    // Act
    const match = await like(mine, camera);

    // Assert
    expect(match).toEqual({ participants: 2 });
    expect(await deck(mine)).toMatchObject({ cards: [], likes: [camera] });
  });
  it("右スワイプで一致した時、次の定期探索で提案が届くこと", async () => {
    // Arrange
    const me = await member();
    const mine = await add(me.owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    await me.like(mine, camera);

    // Act
    await services(d1.db).findExchanges();

    // Assert
    const response = await api(env(), me.muse, "list_proposals", {});
    expect(await response.text()).toContain(camera);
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
  it("候補に入れた品を左にスワイプし直した時、候補と、それに基づく回答待ちの提案が消えること", async () => {
    // Arrange
    const me = await member();
    const mine = await add(me.owner, "本", "絵");
    const camera = await add("other", "カメラ", "本");
    await me.like(mine, camera);
    await services(d1.db).findExchanges();

    // Act
    await me.send("/decisions", { itemId: mine, targetId: camera, decision: "pass" });

    // Assert
    expect(await me.deck(mine)).toMatchObject({ cards: [], likes: [] });
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "cancelled" }]);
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
  it("見送った品をもう一度見る時、本人の見送りだけが消え、候補は残ること", async () => {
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
    const response = await api(env(), someone.muse, "remove_item", { itemId: camera });

    // Assert
    expect(response.status).toBe(200);
    expect((await me.deck(mine)).cards).toEqual([]);
  });
});
