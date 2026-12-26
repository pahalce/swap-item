import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { googleEnv } from "../tests/fake-google.ts";
import { origin, setupGoogle } from "../tests/google.ts";
import { services } from "./composition.ts";
import app from "./index.ts";
import { setConditions } from "./modules/item/domain.ts";
import { ownerId } from "./modules/shared/domain.ts";

const d1 = setupTestD1();
const google = setupGoogle();
const env = () => ({ DB: d1.db, PHOTOS: d1.photos, ...googleEnv });

async function member(name: string) {
  const cookie = await google.signIn(env(), name);
  const owner = await d1.db
    .prepare("SELECT owner FROM accounts WHERE subject=?")
    .bind(name)
    .first<string>("owner");
  const open = async (path: string) =>
    app.request(origin + path, { headers: { Cookie: cookie } }, env());
  return {
    async add(title: string, wants: string) {
      const id = crypto.randomUUID();
      await d1.db
        .prepare("INSERT INTO items(id,owner,title,video,tags) VALUES (?,?,?,?,?)")
        .bind(id, owner, title, "/items/videos/" + id, `["${title}"]`)
        .run();
      const terms = { itemId: id, alternatives: [[wants]], searchable: false };
      await services(d1.db).agent(parse(ownerId, owner)).setConditions(parse(setConditions, terms));
      return id;
    },
    async propose(title: string) {
      const item = await d1.db
        .prepare("SELECT id FROM items WHERE title=?")
        .bind(title)
        .first<string>("id");
      const terms = { itemId: item, alternatives: [["本"]], searchable: false };
      await services(d1.db).agent(parse(ownerId, owner)).setConditions(parse(setConditions, terms));
      return d1.db
        .prepare(
          "SELECT p.id FROM proposals p JOIN participants m ON m.proposal=p.id WHERE m.give=? AND p.status='pending'",
        )
        .bind(item)
        .first<string>("id");
    },
    open,
    page: async (path = "/items/proposals") => (await open(path)).text(),
    answer: (id: string, decision: string, from = origin) =>
      app.request(
        `${origin}/items/proposals/${id}/answer`,
        {
          method: "POST",
          headers: { Cookie: cookie, Origin: from },
          body: new URLSearchParams({ decision }),
        },
        env(),
      ),
  };
}

async function matched() {
  const [taro, hanako] = await Promise.all([member("taro"), member("hanako")]);
  await taro.add("本", "時計");
  const watch = await hanako.add("時計", "本");
  const id = (await d1.db.prepare("SELECT id FROM proposals").first<string>("id")) ?? "";
  return { taro, hanako, watch, id, path: "/items/proposals/" + id };
}

describe("マッチの画面", () => {
  it("マッチした時、どの画面からも自分が決める件数が分かり、内容を確かめられること", async () => {
    const { taro, path } = await matched();

    const [home, list, detail] = await Promise.all([
      taro.page("/items"),
      taro.page(),
      taro.page(path),
    ]);

    expect(home).toContain("あなたが決めるマッチ1件");
    expect(list).toContain(path);
    expect(list).toContain("あなたが決める</h2>");
    expect(detail).toMatch(/「本」を渡して.*「時計」を受け取ります/u);
    expect(detail).toContain("あなたの希望「時計」に合っています");
    expect(detail).toContain("一度決めると取り消せません。");
  });

  it("2人とも「交換する」と決めた時、1人目には返事待ち、2人目の後は両方に成立と出ること", async () => {
    const { taro, hanako, id, path } = await matched();

    const first = await taro.answer(id, "approve");
    const [waiting, invited] = await Promise.all([taro.page(path), hanako.page(path)]);
    await hanako.answer(id, "approve");

    expect(first.headers.get("Location")).toBe(path);
    expect(waiting).toContain("相手の返事待ちです");
    expect(invited).toContain("相手は「交換する」と決めました");
    expect(invited).toContain("決めるとすぐに成立します。");
    expect(waiting).not.toContain("popover");
    expect(await taro.page(path)).toContain("交換が成立しました");
    expect(await hanako.page(path)).toContain("交換が成立しました");
    expect(await taro.page("/items/mine")).toContain("交換済み");
  });

  it("相手がやめた時、マッチが終わったことと理由が出て、返事を求めないこと", async () => {
    const { taro, hanako, id, path, watch } = await matched();
    const before = await taro.page(path);

    await hanako.answer(id, "decline");

    const [list, detail, own] = await Promise.all([
      taro.page(),
      taro.page(path),
      hanako.page(path),
    ]);
    expect(list).toContain("終了したマッチ（1件）");
    expect(list).not.toContain("あなたが決めるマッチ1件");
    expect(before).toContain("/items/videos/" + watch);
    expect(detail).toContain("今回は交換しないことにしました。");
    expect(detail).not.toContain("popover");
    expect(detail).not.toContain("/items/videos/" + watch);
    expect(own).toContain("この交換をやめました");
  });

  it.each([
    { name: "静止画がある", photo: "'/items/photos/' || id", videos: 1 },
    { name: "静止画がない", photo: "NULL", videos: 4 },
  ])("$name品を決める時、動画を$videos本だけ使うこと", async ({ photo, videos }) => {
    const { taro, path } = await matched();
    await d1.db.prepare(`UPDATE items SET photo=${photo}`).run();

    const page = await taro.page(path);

    expect(page.match(/<video/gu)).toHaveLength(videos);
  });

  it("静止画がある時、マッチの一覧と返事の後の小さな枠は動画を使わないこと", async () => {
    const { taro, id, path } = await matched();
    await d1.db.prepare("UPDATE items SET photo='/items/photos/' || id").run();

    const list = await taro.page();
    await taro.answer(id, "approve");
    const waiting = await taro.page(path);

    expect(list).not.toContain("<video");
    expect(waiting.match(/<video/gu)).toHaveLength(1);
  });

  it("進んでいるマッチの写真はすぐに読み込み、終了して畳まれた後は開くまで読み込まないこと", async () => {
    const { taro, hanako, id } = await matched();
    await d1.db.prepare("UPDATE items SET photo='/seed/camera.jpg', video=NULL").run();

    const open = await taro.page();
    await hanako.answer(id, "decline");
    const closed = await taro.page();

    expect(open).toContain('loading="eager"');
    expect(open).not.toContain('loading="lazy"');
    expect(closed).toContain('loading="lazy"');
    expect(closed).not.toContain('loading="eager"');
  });

  it("回答した後に別の返事を送った時、最初の返事が変わらないこと", async () => {
    const { taro, id, path } = await matched();
    await taro.answer(id, "approve");

    const response = await taro.answer(id, "decline");

    expect(response.headers.get("Location")).toBe(path);
    expect(await taro.page(path)).toContain("相手の返事待ちです");
  });

  it("関係のない人がURLを開いたり返事を送ったりした時、内容が分からずマッチも変わらないこと", async () => {
    const { taro, id, path } = await matched();
    const stranger = await member("stranger");

    const response = await stranger.open(path);
    await stranger.answer(id, "decline");

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("時計");
    expect(await taro.page(path)).toContain("この交換でどうですか？");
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
    const { taro, id, path } = await matched();

    const response = await taro.answer(id, decision, from);

    expect(response.status).toBe(status);
    expect(await taro.page(path)).toContain("この交換でどうですか？");
  });

  it("同じ品の別の交換が成立した時、終わったマッチから成立した交換へ進めること", async () => {
    const { taro, hanako, id } = await matched();
    const jiro = await member("jiro");
    await jiro.add("鞄と時計", "本");
    await d1.db.prepare("UPDATE items SET tags='[\"時計\"]' WHERE title='鞄と時計'").run();
    const bag = await jiro.propose("鞄と時計");

    const contested = await taro.page("/items/proposals/" + id);
    await taro.answer(id, "approve");
    await hanako.answer(id, "approve");

    expect(contested).toContain("渡す品のほかのマッチ1件は終わります");
    const closed = await taro.page("/items/proposals/" + bag);
    expect(closed).toContain("「本」は「時計」と交換します。");
    expect(closed).toContain(`href="/items/proposals/${id}"`);
  });

  it("マッチがない時、渡す品の有無に合わせて次にすることが分かること", async () => {
    const [newcomer, owner] = await Promise.all([member("taro"), member("hanako")]);
    await owner.add("時計", "本");

    const [without, having] = await Promise.all([newcomer.page(), owner.page()]);

    expect(without).toContain("渡す品を登録しましょう");
    expect(having).toContain("スワイプで探す");
  });
});
