import { nullable, object, parse, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import { storeItem } from "../tests/stored-item.ts";
import type { StoredState } from "../tests/stored-item.ts";
import { callTool } from "../tests/oauth.ts";
import app from "../tests/app.ts";
import { disconnectBeforeFirstBatch } from "../tests/disconnect.ts";
import { deck as deckData, swipeData } from "../web/contract.ts";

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
      const deck = parse(deckData, await (await send("/deck?item=" + itemId)).json());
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

function add(owner: string, tag: string, state: StoredState = "listed") {
  return storeItem(d1.db, { owner, title: tag, tags: [tag], state });
}

async function matched() {
  const [me, someone] = [await member(), await member()];
  const mine = await add(me.owner, "本");
  const camera = await add(someone.owner, "カメラ");
  await someone.like(camera, mine);
  const match = await me.like(mine, camera);
  return { me, someone, mine, camera, match };
}

const policyOf = ({ headers }: Response) => headers.get("Content-Security-Policy");
const read = async ({ send }: Awaited<ReturnType<typeof member>>, query = "") =>
  parse(swipeData, await (await send(".json" + query)).json());

describe("スワイプ画面", () => {
  it("ログインしている時、画面に付けた印のあるスクリプトだけを動かせること", async () => {
    const { send } = await member();

    const [first, second] = [await send(""), await send("")];

    const nonce = /nonce="([^"]+)"/u.exec(await first.text())?.[1];
    expect(policyOf(first)).toContain(`script-src 'self' 'nonce-${nonce}';`);
    expect(policyOf(second)).not.toBe(policyOf(first));
  });
});

describe("スワイプの情報", () => {
  it.each([".json", "/deck?item=x"])("ログインしていない時、%s は401を返すこと", async (path) => {
    const response = await app.request("/items/swipe" + path, {}, env());

    expect(response.status).toBe(401);
  });
  it("渡す品を選んだ時、その品へのカードと、公開していない品の数が届くこと", async () => {
    const me = await member();
    const book = await add(me.owner, "本");
    await add(me.owner, "ゲーム");
    await add(me.owner, "皿", "private");
    const camera = await add("other", "カメラ");

    const { offers, offerId, unpublished, deck } = await read(me, "?item=" + book);

    expect(offers).toHaveLength(2);
    expect({ offerId, unpublished }).toEqual({ offerId: book, unpublished: 1 });
    expect(deck?.cards).toMatchObject([{ id: camera }]);
  });
  it("渡せない品を選んだ時、渡せる品の先頭に替わること", async () => {
    const me = await member();
    const hidden = await add(me.owner, "皿", "private");
    const book = await add(me.owner, "本");

    const { offerId } = await read(me, "?item=" + hidden);

    expect(offerId).toBe(book);
  });
  it("渡せる品がない時、カードなしで届くこと", async () => {
    const { offers, offerId, deck } = await read(await member());

    expect({ offers, offerId, deck }).toEqual({ offers: [], offerId: null, deck: null });
  });
  it("別の渡す品でマッチした後に相手が断った時、まだ決めていないマッチの組が届き、断られた後は届かないこと", async () => {
    const { me, someone, mine, camera, match } = await matched();
    const other = await add(me.owner, "ゲーム");
    const read = async () =>
      parse(deckData, await (await me.send("/deck?item=" + other)).json()).unansweredPairs;

    const before = await read();
    await callTool(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "decline",
    });
    const after = await read();

    expect(before).toEqual([{ itemId: mine, targetId: camera }]);
    expect(after).toEqual([]);
  });
  it("マッチを自分が決めた時、「ほしい」の一覧でも決めた後だと分かること", async () => {
    const { me, mine, match } = await matched();
    const before = await read(me, "?item=" + mine);

    await callTool(env(), me.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "approve",
    });

    const after = await read(me, "?item=" + mine);
    expect(before.deck?.likes).toMatchObject([{ match: { answered: false } }]);
    expect(after.deck?.likes).toMatchObject([{ match: { answered: true } }]);
  });
});

describe("カードに出る品", () => {
  it("公開状態の異なる品がある時、他人の公開中で未交換の品だけが出ること", async () => {
    const { owner, deck } = await member();
    const mine = await add(owner, "本");
    await add(owner, "自分の別の品");
    const listed = await add("other", "公開中");
    await add("other", "非公開", "private");
    await add("other", "交換済み", "exchanged");

    const { cards } = await deck(mine);

    expect(cards).toEqual([listed]);
  });
  it("自分の品をほしい人がいる時、新着より先に、その人の品が出て、ほしい人がいると分かること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const other = await add(me.owner, "ゲーム");
    const camera = await add(someone.owner, "カメラ");
    const stored = { owner: "other", tags: ["皿"] };
    const older = await storeItem(d1.db, { ...stored, createdAt: 1 });
    const newer = await storeItem(d1.db, { ...stored, createdAt: 2 });
    await someone.like(camera, mine);
    const read = async (item: string) => (await me.send("/deck?item=" + item)).json();

    const wanted = await read(mine);
    const unwanted = await read(other);

    expect(wanted).toMatchObject({
      cards: [
        { id: camera, wantsYours: true },
        { id: newer, wantsYours: false },
        { id: older, wantsYours: false },
      ],
    });
    expect(unwanted).toMatchObject({
      cards: [{ id: newer }, { id: older }, { id: camera, wantsYours: false }],
    });
  });
  it.each([
    { count: 20, hasMore: false },
    { count: 21, hasMore: true },
  ])(
    "候補が $count 件の時、20件まで渡し、続きの有無が $hasMore になること",
    async ({ count, hasMore }) => {
      const { owner, deck } = await member();
      const mine = await add(owner, "本");
      for (let i = 0; i < count; i++) {
        await add("other", "品" + i);
      }

      const dealt = await deck(mine);

      expect(dealt.cards).toHaveLength(20);
      expect(dealt.hasMore).toBe(hasMore);
    },
  );
  it("他人の品を渡す品に指定した時、404を返すこと", async () => {
    const { send } = await member();
    const theirs = await add("other", "カメラ");

    const response = await send("/deck?item=" + theirs);

    expect(response.status).toBe(404);
  });
});

describe("AIがスワイプへ案内する時", () => {
  it("カードが出る間だけ案内し、すべて見送ったら止め、見送りを取り消したらまた案内すること", async () => {
    const { owner, token, send, deck } = await member();
    const book = await add(owner, "本");
    const camera = await add("other", "カメラ");
    const seen = async () => ({
      cards: (await deck(book)).cards,
      invited: JSON.stringify(await callTool(env(), token, "matching_report")).includes(
        "/items/swipe?item=" + book,
      ),
    });

    const listed = await seen();
    await send("/decisions", { itemId: book, targetId: camera, decision: "pass" });
    const passed = await seen();
    await send("/reset", {});
    const restored = await seen();

    expect(listed).toEqual({ cards: [camera], invited: true });
    expect(passed).toEqual({ cards: [], invited: false });
    expect(restored).toEqual({ cards: [camera], invited: true });
  });
});

describe("スワイプの記録", () => {
  it("相手も自分の品を「ほしい」に入れている品を右にスワイプした時、「ほしい」に入り、双方がその場でマッチすること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const camera = await add(someone.owner, "カメラ");
    await someone.like(camera, mine);

    const match = await me.like(mine, camera);

    expect(match).toEqual({ proposalId: expect.any(String) });
    expect(await me.deck(mine)).toMatchObject({ cards: [], likes: [camera] });
    for (const { token } of [me, someone]) {
      const proposals = await callTool(env(), token, "list_proposals");
      expect(proposals).toMatchObject({
        proposals: [{ id: match?.proposalId, status: expect.stringContaining("本人の返事待ち") }],
      });
    }
  });
  it.each([
    {
      entry: "右スワイプ",
      path: "/items/swipe/decisions",
      body: (itemId: string, targetId: string) => ({ itemId, targetId, decision: "like" }),
    },
    {
      entry: "AIのツール",
      path: "/mcp",
      body: (itemId: string, targetId: string) => ({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "register_interest", arguments: { itemId, targetId } },
      }),
    },
  ])(
    "2人目が「ほしい」を送った直後に接続が切れた時（$entry）、マッチが成立すること",
    async ({ path, body }) => {
      const [me, someone] = [await member(), await member()];
      const mine = await add(me.owner, "本");
      const camera = await add(someone.owner, "カメラ");
      await someone.like(camera, mine);

      await disconnectBeforeFirstBatch(d1.db, (db, context) =>
        app.request(
          origin + path,
          {
            method: "POST",
            headers: {
              cookie: me.cookie,
              Authorization: "Bearer " + me.token,
              "Content-Type": "application/json",
              Accept: "application/json, text/event-stream",
            },
            body: JSON.stringify(body(mine, camera)),
          },
          { ...env(), DB: db },
          context,
        ),
      );

      const { deck } = await read(someone, "?item=" + camera);
      expect(deck?.likes).toMatchObject([{ match: { answered: false } }]);
    },
  );
  it("「ほしい」だけが残ってマッチがない時、もう一度右にスワイプすると、マッチが成立すること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const camera = await add(someone.owner, "カメラ");
    await someone.like(camera, mine);
    await d1.db
      .prepare("INSERT INTO interests(id,give,target) VALUES (?,?,?)")
      .bind(crypto.randomUUID(), mine, camera)
      .run();

    const match = await me.like(mine, camera);

    expect(match).not.toBeNull();
  });
  it("相手が自分の品を「ほしい」に入れていない品を右にスワイプした時、「ほしい」に入るだけでマッチしないこと", async () => {
    const { owner, like, deck } = await member();
    const mine = await add(owner, "本");
    const camera = await add("other", "カメラ");

    const match = await like(mine, camera);

    expect(match).toBeNull();
    expect((await deck(mine)).likes).toEqual([camera]);
    expect((await d1.db.prepare("SELECT id FROM proposals").all()).results).toEqual([]);
  });
  it("左にスワイプした時、どの品を渡す時にも出なくなること", async () => {
    const { owner, send, deck } = await member();
    const book = await add(owner, "本");
    const game = await add(owner, "ゲーム");
    const camera = await add("other", "カメラ");

    await send("/decisions", { itemId: book, targetId: camera, decision: "pass" });

    expect((await deck(book)).cards).toEqual([]);
    expect((await deck(game)).cards).toEqual([]);
  });
  it("見送った品がまだ交換できる時だけ、見直せると伝えること", async () => {
    const { owner, send, deck } = await member();
    const book = await add(owner, "本");
    const camera = await add("other", "カメラ");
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
  it.each([
    { answer: "交換する", decision: "approve" },
    { answer: "交換しない", decision: "decline" },
  ])(
    "相手が先に「$answer」と返事をした品を見送った時、見直せると伝えないこと",
    async ({ decision }) => {
      const { me, someone, mine, camera, match } = await matched();
      await callTool(env(), someone.token, "respond_to_proposal", {
        proposalId: match?.proposalId,
        decision,
      });

      await me.send("/decisions", { itemId: mine, targetId: camera, decision: "pass" });

      expect((await me.deck(mine)).hasPassed).toBe(false);
    },
  );
  it("ある渡す品で「ほしい」に入れた品を別の渡す品で見送った時、「ほしい」に入れていない渡す品でだけ見直せると伝えること", async () => {
    const { owner, send, like, deck } = await member();
    const book = await add(owner, "本");
    const game = await add(owner, "ゲーム");
    const camera = await add("other", "カメラ");
    await like(book, camera);

    await send("/decisions", { itemId: game, targetId: camera, decision: "pass" });

    expect((await deck(book)).hasPassed).toBe(false);
    expect((await deck(game)).hasPassed).toBe(true);
  });
  it("「ほしい」に入れた品を左にスワイプし直した時、「ほしい」と、まだ返事のないマッチが消えること", async () => {
    const { me, mine, camera } = await matched();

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
    const { me, someone, mine, camera, match } = await matched();
    await callTool(env(), someone.token, "respond_to_proposal", {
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
    const { me, someone, mine, camera, match } = await matched();
    await callTool(env(), someone.token, "respond_to_proposal", {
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
  it("「ほしい」に入れた品が公開を終えた後に見送った時、409を返し、「ほしい」とまだ返事のないマッチは消えること", async () => {
    const { me, mine, camera } = await matched();
    await d1.db.prepare("UPDATE items SET search_text=NULL WHERE id=?").bind(camera).run();

    const response = await me.send("/decisions", {
      itemId: mine,
      targetId: camera,
      decision: "pass",
    });

    expect(response.status).toBe(409);
    const interests = d1.db.prepare("SELECT target FROM interests WHERE give=?").bind(mine);
    expect((await interests.all()).results).toEqual([]);
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "cancelled" }]);
  });
  it("見送りの保存に失敗した時、「ほしい」とマッチが残ること", async () => {
    const { me, mine, camera } = await matched();
    await d1.db
      .prepare(
        "CREATE TRIGGER fail_pass BEFORE INSERT ON passes BEGIN SELECT RAISE(ABORT,'fail'); END",
      )
      .run();

    const response = await me.send("/decisions", {
      itemId: mine,
      targetId: camera,
      decision: "pass",
    });

    expect(response.status).toBe(500);
    expect((await me.deck(mine)).likes).toEqual([camera]);
    const proposals = await d1.db.prepare("SELECT status FROM proposals").all();
    expect(proposals.results).toEqual([{ status: "pending" }]);
  });
  it("相手がマッチを断った時、「ほしい」には終わったと出て、外してもカードに戻らないこと", async () => {
    const { me, someone, mine, camera, match } = await matched();
    await callTool(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "decline",
    });
    const read = () => me.send("/deck?item=" + mine);

    const before = await read();
    await me.send("/undo", { itemId: mine, targetId: camera, decision: "like" });
    const after = await read();

    expect(await before.json()).toMatchObject({
      likes: [{ id: camera, match: null, ended: true }],
    });
    expect(await after.json()).toMatchObject({ cards: [], likes: [] });
  });
  it("自分の別の品だけを相手がほしい時、選んだ品がマッチしたと伝えないこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const other = await add(me.owner, "ゲーム");
    const camera = await add(someone.owner, "カメラ");
    await someone.like(camera, other);

    const match = await me.like(mine, camera);

    expect(match).toBeNull();
  });
  it("断られた相手を「ほしい」に入れ直した時、マッチせず、前のマッチが終わったと出ること", async () => {
    const { me, someone, mine, camera, match } = await matched();
    await callTool(env(), someone.token, "respond_to_proposal", {
      proposalId: match?.proposalId,
      decision: "decline",
    });
    await me.send("/undo", { itemId: mine, targetId: camera, decision: "like" });

    const again = await me.like(mine, camera);

    expect(again).toBeNull();
    expect(await (await me.send("/deck?item=" + mine)).json()).toMatchObject({
      likes: [{ id: camera, match: null, ended: true }],
    });
  });
  it("相手が「ほしい」から外してマッチが終わった時、終わったと出て、相手が入れ直すとまたマッチすること", async () => {
    const { me, someone, mine, camera, match } = await matched();
    const read = async () => (await me.send("/deck?item=" + mine)).json();
    await someone.send("/undo", { itemId: camera, targetId: mine, decision: "like" });

    const ended = await read();
    const again = await someone.like(camera, mine);

    expect(ended).toMatchObject({ likes: [{ id: camera, match: null, ended: true }] });
    expect(again).toEqual({ proposalId: expect.any(String) });
    expect(again).not.toEqual(match);
    expect(await read()).toMatchObject({ likes: [{ id: camera, match: again }] });
  });
  it("「ほしい」に入れた品が非公開になった時、再び公開されても「ほしい」に戻らないこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const camera = await add(someone.owner, "カメラ");
    await me.like(mine, camera);

    for (const searchable of [false, true]) {
      await callTool(env(), someone.token, "set_visibility", { itemId: camera, searchable });
    }

    expect(await me.deck(mine)).toMatchObject({ cards: [camera], likes: [] });
  });
  it("複数の品を「ほしい」に入れた時、後に入れた品から並ぶこと", async () => {
    const { owner, like, deck } = await member();
    const mine = await add(owner, "本");
    const [camera, clock] = [await add("other", "カメラ"), await add("other", "時計")];
    await like(mine, camera);
    await like(mine, clock);

    const { likes } = await deck(mine);

    expect(likes).toEqual([clock, camera]);
  });
  it("他人だけが見送っている時、見直せると伝えないこと", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const theirs = await add(someone.owner, "皿");
    const clock = await add("other", "時計");
    await someone.send("/decisions", { itemId: theirs, targetId: clock, decision: "pass" });

    const { hasPassed } = await me.deck(mine);

    expect(hasPassed).toBe(false);
  });
  it.each(["exchanged", "private"] as const)(
    "渡す品が%sになっていた時、相手の品の理由と区別して404を返すこと",
    async (state) => {
      const { owner, send } = await member();
      const mine = await add(owner, "本", state);
      const camera = await add("other", "カメラ");

      const response = await send("/decisions", {
        itemId: mine,
        targetId: camera,
        decision: "like",
      });

      expect(response.status).toBe(404);
    },
  );
  it.each(["like", "pass"])("%sを取り消した時、同じ品がまた出ること", async (decision) => {
    const { owner, send, deck } = await member();
    const mine = await add(owner, "本");
    const camera = await add("other", "カメラ");
    const choice = { itemId: mine, targetId: camera, decision };
    await send("/decisions", choice);

    const response = await send("/undo", choice);

    expect(response.status).toBe(200);
    expect(await deck(mine)).toMatchObject({ cards: [camera], likes: [] });
  });
  it("見送った品をもう一度見る時、本人の見送りだけが消え、「ほしい」は残ること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const theirs = await add(someone.owner, "皿");
    const [camera, clock] = [await add("other", "カメラ"), await add("other", "時計")];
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
      const mine = await add(owner, "本");
      const gone = await add("other", "カメラ", "private");

      const response = await send("/decisions", { itemId: mine, targetId: gone, decision });

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: expect.any(String) });
    },
  );
  it("別のサイトから送られた時、403を返し記録しないこと", async () => {
    const { cookie, owner, deck } = await member();
    const mine = await add(owner, "本");
    const camera = await add("other", "カメラ");

    const response = await app.request(
      origin + "/items/swipe/decisions",
      {
        method: "POST",
        headers: { cookie, origin: "https://evil.example" },
        body: JSON.stringify({ itemId: mine, targetId: camera, decision: "pass" }),
      },
      env(),
    );

    expect(response.status).toBe(403);
    expect((await deck(mine)).cards).toEqual([camera]);
  });
  it("見送られた品を持ち主が削除する時、削除できること", async () => {
    const [me, someone] = [await member(), await member()];
    const mine = await add(me.owner, "本");
    const camera = await add(someone.owner, "カメラ");
    await me.send("/decisions", { itemId: mine, targetId: camera, decision: "pass" });

    const result = await callTool(env(), someone.token, "remove_item", { itemId: camera });

    expect(result).toMatchObject({ id: camera, removed: true });
    expect((await me.deck(mine)).cards).toEqual([]);
  });
});
