import { array, nullable, number, object, parse, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { rejected } from "../tests/mcp.ts";
import { setupMembers } from "../tests/members.ts";
import { storeItem, storeProposal } from "../tests/stored-item.ts";
import { callTool } from "../tests/oauth.ts";
import app from "../tests/app.ts";
import { itemData } from "../web/contract.ts";

const d1 = setupTestD1();
const { env, member } = setupMembers(d1);

async function connected() {
  const { owner, cookie, token } = await member();
  return {
    owner,
    open: (path: string) => app.request(origin + path, { headers: { cookie } }, env()),
    call: (name: string, input?: object) => callTool(env(), token, name, input),
  };
}
const ids = (items: unknown) => parse(array(object({ id: string() })), items).map(({ id }) => id);
const found = (result: unknown) =>
  ids(parse(object({ items: array(object({ id: string() })) }), result).items);

const targets = (result: unknown) =>
  parse(object({ interests: array(object({ targetId: string() })) }), result).interests.map(
    ({ targetId }) => targetId,
  );

describe("公開の設定", () => {
  it("品を公開し、また非公開にした時、その間だけ他人の一覧に出ること", async () => {
    const [me, other] = [await connected(), await connected()];
    const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"], state: "private" });
    const browse = async () => found(await other.call("browse_items"));

    const published = await me.call("set_visibility", { itemId, searchable: true });
    const whilePublished = await browse();
    const hidden = await me.call("set_visibility", { itemId, searchable: false });
    const afterwards = await browse();

    expect(published).toMatchObject({ id: itemId, status: "公開中" });
    expect(whilePublished).toEqual([itemId]);
    expect(hidden).toMatchObject({ id: itemId, status: "非公開" });
    expect(afterwards).toEqual([]);
  });

  it("公開中の品をもう一度公開した時、「ほしい」とマッチが残ること", async () => {
    const [me, other] = [await connected(), await connected()];
    const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"] });
    const targetId = await storeItem(d1.db, { owner: other.owner, tags: ["時計"] });
    await me.call("register_interest", { itemId, targetId });
    await other.call("register_interest", { itemId: targetId, targetId: itemId });

    await me.call("set_visibility", { itemId, searchable: true });

    expect(await me.call("list_proposals")).toMatchObject({
      proposals: [{ status: expect.stringContaining("本人の返事待ち") }],
    });
    expect(targets(await other.call("list_interests"))).toEqual([itemId]);
  });
});

async function candidate() {
  const me = await connected();
  const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"] });
  const targetId = await storeItem(d1.db, { owner: "other", tags: ["時計"] });
  await me.call("register_interest", { itemId, targetId });
  return { me, pair: { itemId, targetId } };
}

describe("「ほしい」に入れた品", () => {
  it("他人が「ほしい」から外すよう求めた時、「ほしい」に残ること", async () => {
    const { me, pair } = await candidate();
    const stranger = await connected();

    const result = await stranger.call("remove_interest", pair);

    expect(result).toEqual(rejected("「ほしい」から外せません"));
    expect(targets(await me.call("list_interests"))).toEqual([pair.targetId]);
  });

  it("「ほしい」に入れた品が別の人と交換済みになった時、「ほしい」の一覧から消えること", async () => {
    const { me, pair } = await candidate();
    await d1.db.prepare("UPDATE items SET exchanged=1 WHERE id=?").bind(pair.targetId).run();

    const interests = await me.call("list_interests");

    expect(targets(interests)).toEqual([]);
  });
});

describe("交換相手の動画と写真", () => {
  it.each([
    { status: "accepted", expected: 200 },
    { status: "cancelled", expected: 404 },
  ] as const)(
    "非公開の品を受け取るマッチが $status の時、動画の閲覧に $expected を返すこと",
    async ({ status, expected }) => {
      const me = await connected();
      const id = crypto.randomUUID();
      const video = "/items/videos/" + id;
      const give = await storeItem(d1.db, { owner: me.owner, tags: ["本"] });
      await storeItem(d1.db, { id, owner: "other", tags: ["本"], video, state: "private" });
      await d1.photos.put("videos/" + id, "video");
      await storeProposal(d1.db, {
        status,
        members: [
          { owner: me.owner, give, receive: id },
          { owner: "other", give: id, receive: give },
        ],
      });

      const response = await me.open(video);

      expect(response.status).toBe(expected);
    },
  );

  it("写真を返す時、ブラウザが別の種類のファイルと解釈しないよう指定すること", async () => {
    const me = await connected();
    const id = crypto.randomUUID();
    const photo = "/items/photos/" + id;
    await storeItem(d1.db, { id, owner: me.owner, tags: ["本"], photo });
    await d1.photos.put(id, "<script>");

    const response = await me.open(photo);

    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});

async function linkedItems() {
  const [me, other] = [await connected(), await connected()];
  const itemId = await storeItem(d1.db, { owner: me.owner, title: "本", tags: ["本"] });
  const add = (title: string) => storeItem(d1.db, { owner: other.owner, title, tags: ["雑貨"] });
  const [matched, wanted, wanting] = [await add("時計"), await add("靴"), await add("皿")];
  await me.call("register_interest", { itemId, targetId: matched });
  await me.call("register_interest", { itemId, targetId: wanted });
  await other.call("register_interest", { itemId: matched, targetId: itemId });
  await other.call("register_interest", { itemId: wanting, targetId: itemId });
  return { me, itemId };
}

async function linkedTitles(me: Awaited<ReturnType<typeof connected>>, answer: string) {
  const urls = Array.from(answer.matchAll(/"url":"([^"]+)"/gu), ([, url = ""]) => new URL(url));
  const titles = urls.map(async ({ pathname }) => {
    const { opened } = parse(itemData, await (await me.open(pathname + ".json")).json());
    return opened?.item.title ?? "開けない品";
  });
  return new Set(await Promise.all(titles));
}

describe("AIに渡す品のURL", () => {
  it.each([
    { name: "search_items", args: () => ({ keywords: ["皿"] }), titles: ["皿", "本", "時計"] },
    { name: "browse_items", titles: ["時計", "靴", "皿"] },
    {
      name: "find_exchange_candidates",
      args: (itemId: string) => ({ itemId }),
      titles: ["皿"],
    },
    { name: "list_interests", titles: ["時計", "靴"] },
    { name: "list_items", titles: ["本"] },
    { name: "list_proposals", titles: ["本", "時計"] },
  ])(
    "$name が品を返す時、どの品にも、本人が開けるその品のページのURLが付くこと",
    async ({ name, args, titles }) => {
      const { me, itemId } = await linkedItems();

      const answer = JSON.stringify(await me.call(name, args?.(itemId)));

      expect(await linkedTitles(me, answer)).toEqual(new Set(titles));
    },
  );

  it.each([
    { state: "listed", titles: ["本", "時計"] },
    { state: "private", titles: ["本"] },
  ] as const)(
    "「交換しない」で終わったマッチの相手の品が $state の時、開ける品だけにURLが付くこと",
    async ({ state, titles }) => {
      const me = await connected();
      const give = await storeItem(d1.db, { owner: me.owner, title: "本", tags: ["本"] });
      const id = crypto.randomUUID();
      const video = "/items/videos/" + id;
      await storeItem(d1.db, { id, owner: "other", title: "時計", tags: ["時計"], video, state });
      await storeProposal(d1.db, {
        status: "declined",
        members: [{ owner: me.owner, give, receive: id }],
      });

      const answer = JSON.stringify(await me.call("list_proposals"));

      expect(await linkedTitles(me, answer)).toEqual(new Set(titles));
      expect(answer).not.toContain(video);
    },
  );
});

describe("検索と一覧の並び", () => {
  it("一致する語の数が違う品がある時、多く一致する品から返すこと", async () => {
    const me = await connected();
    const one = await storeItem(d1.db, { id: "a", owner: "other", tags: ["ケトル"] });
    const two = await storeItem(d1.db, { id: "b", owner: "other", tags: ["ケトル", "登山"] });

    const result = await me.call("search_items", { keywords: ["ケトル", "登山"] });

    expect(found(result)).toEqual([two, one]);
  });

  it("テスト用の品を大文字の品名と全角のタグで保存した時、登録した品と同じく、その表記で見つかること", async () => {
    const me = await connected();
    const cd = await storeItem(d1.db, { owner: "other", title: "CD", tags: ["ＤＶＤ"] });

    const byWord = await me.call("search_items", { keywords: ["CD"] });
    const byTag = await me.call("search_items", { tags: ["ＤＶＤ"] });

    expect(found(byWord)).toEqual([cd]);
    expect(found(byTag)).toEqual([cd]);
  });

  it("自分の品をほしい人の品が表示件数を超える時、続きがあると伝え、除外した品は返さないこと", async () => {
    const me = await connected();
    const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"] });
    for (const title of ["時計1", "時計2"]) {
      const { owner, call } = await connected();
      const offered = await storeItem(d1.db, { owner, title, tags: ["時計"] });
      await call("register_interest", { itemId: offered, targetId: itemId });
    }
    const page = object({ items: array(object({ id: string() })) });

    const first = await me.call("find_exchange_candidates", { itemId, limit: 1 });
    const seen = ids(parse(page, first).items);
    const next = await me.call("find_exchange_candidates", {
      itemId,
      limit: 1,
      excludeItemIds: seen,
    });

    expect(first).toMatchObject({ hasMore: true });
    expect(next).toMatchObject({ hasMore: false });
    expect(seen).toHaveLength(1);
    expect(ids(parse(page, next).items)).toHaveLength(1);
    expect(ids(parse(page, next).items)).not.toEqual(seen);
  });

  it("返事待ちのマッチが4件ある時、検索には新しい3件だけを返し、一覧は新しい順にすること", async () => {
    const me = await connected();
    const titles = ["1番目", "2番目", "3番目", "4番目"];
    for (const [createdAt, title] of titles.entries()) {
      const give = await storeItem(d1.db, { owner: me.owner, tags: ["本"], state: "private" });
      const receive = await storeItem(d1.db, { owner: title, title, tags: ["時計"] });
      const id = await storeProposal(d1.db, { members: [{ owner: me.owner, give, receive }] });
      await d1.db.prepare("UPDATE proposals SET created_at=? WHERE id=?").bind(createdAt, id).run();
    }
    const offers = array(object({ receive: object({ title: string() }) }));
    const received = (value: unknown) => parse(offers, value).map(({ receive }) => receive.title);

    const all = await me.call("list_proposals");
    const search = await me.call("search_items", { keywords: ["時計"] });

    const newestFirst = titles.toReversed();
    expect(received(parse(object({ proposals: offers }), all).proposals)).toEqual(newestFirst);
    expect(
      received(parse(object({ unansweredMatches: offers }), search).unansweredMatches),
    ).toEqual(newestFirst.slice(0, 3));
  });

  it("終わったマッチだけがある時、報告の本人と相手の返事待ちが0件になること", async () => {
    const me = await connected();
    const give = await storeItem(d1.db, { owner: me.owner, tags: ["本"] });
    const receive = await storeItem(d1.db, { owner: "other", tags: ["時計"] });
    const id = await storeProposal(d1.db, {
      status: "cancelled",
      members: [{ owner: me.owner, give, receive }],
    });
    const read = () => me.call("matching_report");

    const unanswered = await read();
    await d1.db
      .prepare("UPDATE participants SET decision='approve' WHERE proposal=?")
      .bind(id)
      .run();
    const answered = await read();

    for (const result of [unanswered, answered]) {
      expect(result).toMatchObject({ report: { unanswered: 0, waiting: 0 } });
    }
  });

  it("交換済みの品がある時、報告にその件数が出ること", async () => {
    const me = await connected();
    await storeItem(d1.db, { owner: me.owner, tags: ["本"], state: "exchanged" });

    const result = await me.call("matching_report");

    const report = object({ report: nullable(object({ exchanged: number() })) });
    expect(parse(report, result).report?.exchanged).toBe(1);
  });
});

it("別のサイトのページがAIのトークンでMCPを呼んだ時、403を返すこと", async () => {
  const { token } = await member();

  const response = await app.request(
    origin + "/mcp",
    {
      method: "POST",
      headers: { Authorization: "Bearer " + token, Origin: "https://evil.example" },
      body: "{}",
    },
    env(),
  );

  expect(response.status).toBe(403);
});

it("別のサイトから接続の許可が送られた時、403を返すこと", async () => {
  const { cookie } = await member();

  const response = await app.request(
    origin + "/oauth/authorize",
    {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://evil.example" },
      body: new URLSearchParams({ handle: "x", answer: "allow" }),
    },
    env(),
  );

  expect(response.status).toBe(403);
});

it.each([
  { count: 20, outcome: "検索結果", expected: { items: [] } },
  {
    count: 21,
    outcome: "タグの入力エラー",
    expected: rejected("入力形式を確認してください。tags: "),
  },
])("タグを $count 個指定して探した時、$outcome を返すこと", async ({ count, expected }) => {
  const { token } = await member();
  const tags = Array.from({ length: count }, (_, i) => `タグ${i}`);

  const result = await callTool(env(), token, "search_items", { tags });

  expect(result).toMatchObject(expected);
});
