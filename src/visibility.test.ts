import { array, nullable, number, object, parse, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import { storeItem, storeProposal } from "../tests/stored-item.ts";
import { api } from "../tests/video.ts";
import app from "./index.ts";

const d1 = setupTestD1();
const { env, member } = setupMembers(d1);

async function connected() {
  const { owner, cookie, token } = await member();
  return {
    owner,
    token,
    open: (path: string) => app.request(origin + path, { headers: { cookie } }, env()),
    call: async (name: string, input: object = {}) => (await api(env(), token, name, input)).json(),
  };
}
const ids = (items: unknown) => parse(array(object({ id: string() })), items).map(({ id }) => id);
const found = (result: unknown) =>
  ids(parse(object({ items: array(object({ id: string() })) }), result).items);

const targets = (result: unknown) =>
  parse(array(object({ targetId: string() })), result).map(({ targetId }) => targetId);

describe("公開設定の維持", () => {
  it.each([
    { state: "private", visible: false },
    { state: "listed", visible: true },
  ] as const)(
    "$state の品の交換条件だけを変えた時、公開状態が変わらないこと",
    async ({ state, visible }) => {
      const [me, other] = [await connected(), await connected()];
      const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"], state });

      await me.call("set_conditions", { itemId, alternatives: [["靴"]] });

      expect(await me.call("list_items")).toMatchObject([{ status: state, criteria: [["靴"]] }]);
      expect(found(await other.call("browse_items"))).toEqual(visible ? [itemId] : []);
    },
  );

  it("自分の公開中の品だけが希望に一致する時、一致する品がないと警告すること", async () => {
    const me = await connected();
    await storeItem(d1.db, { owner: me.owner, tags: ["靴"] });
    const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"], state: "draft" });

    const result = await me.call("set_conditions", { itemId, alternatives: [["靴"]] });

    expect(result).toMatchObject({ warnings: [{ code: "no_matching_listings" }] });
  });
});

async function candidate() {
  const me = await connected();
  const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"], wants: "靴" });
  const targetId = await storeItem(d1.db, { owner: "other", tags: ["時計"], wants: "絵" });
  await me.call("register_interest", { itemId, targetId });
  return { me, pair: { itemId, targetId } };
}

describe("交換候補", () => {
  it("他人が候補の解除を求めた時、候補が残ること", async () => {
    const { me, pair } = await candidate();
    const stranger = await connected();

    const response = await api(env(), stranger.token, "remove_interest", pair);

    expect(response.status).toBe(400);
    expect(targets(await me.call("list_interests"))).toEqual([pair.targetId]);
  });

  it("候補の品が別の人と交換済みになった時、候補の一覧から消えること", async () => {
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
    "非公開の品を受け取る提案が $status の時、動画の閲覧に $expected を返すこと",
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

describe("検索と候補の並び", () => {
  it("一致する語の数が違う品がある時、多く一致する品から返すこと", async () => {
    const me = await connected();
    const one = await storeItem(d1.db, { id: "a", owner: "other", tags: ["ケトル"] });
    const two = await storeItem(d1.db, { id: "b", owner: "other", tags: ["ケトル", "登山"] });

    const result = await me.call("search_items", { keywords: ["ケトル", "登山"] });

    expect(found(result)).toEqual([two, one]);
  });

  it("候補が表示件数を超える時、続きがあると伝え、除外した品は返さないこと", async () => {
    const me = await connected();
    const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"], wants: "時計" });
    for (const title of ["時計1", "時計2"]) {
      await storeItem(d1.db, { owner: title, title, tags: ["時計"] });
    }
    const page = object({ candidates: array(object({ id: string() })) });

    const first = await me.call("find_exchange_candidates", { itemId, limit: 1 });
    const seen = ids(parse(page, first).candidates);
    const next = await me.call("find_exchange_candidates", {
      itemId,
      limit: 1,
      excludeItemIds: seen,
    });

    expect(first).toMatchObject({ hasMore: true });
    expect(next).toMatchObject({ hasMore: false });
    expect(seen).toHaveLength(1);
    expect(ids(parse(page, next).candidates)).toHaveLength(1);
    expect(ids(parse(page, next).candidates)).not.toEqual(seen);
  });

  it("誰ともつながらない品だけがある時、自分の希望に合う品から順に出ること", async () => {
    const me = await connected();
    const itemId = await storeItem(d1.db, { owner: me.owner, tags: ["本"], wants: "時計" });
    const wanted = await storeItem(d1.db, { owner: "other", tags: ["時計"], wants: "絵" });
    const newer = await storeItem(d1.db, {
      owner: "other",
      tags: ["皿"],
      wants: "絵",
      createdAt: 1,
    });

    const deck = await (await me.open("/items/swipe/deck?item=" + itemId)).json();

    const cards = object({ cards: array(object({ id: string() })) });
    expect(ids(parse(cards, deck).cards)).toEqual([wanted, newer]);
  });

  it("提案が4件ある時、検索のおすすめには新しい3件だけを返し、一覧は新しい順にすること", async () => {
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
    expect(received(all)).toEqual(newestFirst);
    expect(received(parse(object({ recommendations: offers }), search).recommendations)).toEqual(
      newestFirst.slice(0, 3),
    );
  });

  it("終わった提案だけがある時、報告の未回答と返事待ちが0件になること", async () => {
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
  { count: 20, status: 200 },
  { count: 21, status: 400 },
])("タグを $count 個指定して探した時、$status を返すこと", async ({ count, status }) => {
  const { token } = await member();
  const tags = Array.from({ length: count }, (_, i) => `タグ${i}`);

  const response = await api(env(), token, "search_items", { tags });

  expect(response.status).toBe(status);
});
