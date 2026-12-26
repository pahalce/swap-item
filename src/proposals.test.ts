import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { googleEnv } from "../tests/fake-google.ts";
import { origin, setupGoogle } from "../tests/google.ts";
import { services } from "./composition.ts";
import app from "./index.ts";

const d1 = setupTestD1();
const google = setupGoogle();
const env = () => ({ DB: d1.db, PHOTOS: d1.photos, ...googleEnv });

/** ログイン済みの利用者。 */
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
        .prepare("INSERT INTO items(id,owner,title,video,tags,criteria) VALUES (?,?,?,?,?,?)")
        .bind(id, owner, title, "/items/videos/" + id, `["${title}"]`, `[["${wants}"]]`)
        .run();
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

/** 本と時計を持つ2人に、交換の提案が届いた状態。 */
async function matched() {
  const [taro, hanako] = await Promise.all([member("taro"), member("hanako")]);
  await taro.add("本", "時計");
  await hanako.add("時計", "本");
  await services(d1.db).findExchanges();
  const id = (await d1.db.prepare("SELECT id FROM proposals").first<string>("id")) ?? "";
  return { taro, hanako, id, path: "/items/proposals/" + id };
}

describe("交換の提案の画面", () => {
  it("提案が届いた時、どの画面からも返事待ちの件数が分かり、内容を確かめられること", async () => {
    // Arrange
    const { taro, path } = await matched();

    // Act
    const [home, list, detail] = await Promise.all([
      taro.page("/items"),
      taro.page(),
      taro.page(path),
    ]);

    // Assert
    expect(home).toContain("返事待ち1件");
    expect(list).toContain(path);
    expect(list).toContain("あなたの返事待ち");
    expect(detail).toContain("「本」を渡して「時計」を受け取る");
    expect(detail).toContain("あなたの希望「時計」に合っています");
    expect(detail).toContain("取り消せません");
  });

  it("2人とも承認した時、1人目には返事待ち、2人目の後は両方に成立と出ること", async () => {
    // Arrange
    const { taro, hanako, id, path } = await matched();

    // Act
    const first = await taro.answer(id, "approve");
    const waiting = await taro.page(path);
    await hanako.answer(id, "approve");

    // Assert
    expect(first.headers.get("Location")).toBe(path);
    expect(waiting).toContain("ほかの1人の返事を待っています");
    expect(waiting).not.toContain("popover");
    expect(await taro.page(path)).toContain("交換が成立しました");
    expect(await hanako.page(path)).toContain("交換が成立しました");
    expect(await taro.page("/items/mine")).toContain("交換済み");
  });

  it("相手が見送った時、提案が終わったことと理由が出て、返事を求めないこと", async () => {
    // Arrange
    const { taro, hanako, id, path } = await matched();

    // Act
    await hanako.answer(id, "decline");

    // Assert
    const [list, detail, own] = await Promise.all([
      taro.page(),
      taro.page(path),
      hanako.page(path),
    ]);
    expect(list).toContain("終了した提案（1件）");
    expect(list).not.toContain("返事待ち1件");
    expect(detail).toContain("参加者のだれかが見送りました");
    expect(detail).not.toContain("popover");
    // 相手の動画は、提案が終わると見られない。
    expect(detail).toContain("動画は見られなくなりました");
    expect(own).toContain("この提案を見送りました");
  });

  it("回答した後に別の返事を送った時、最初の返事が変わらないこと", async () => {
    // Arrange
    const { taro, id, path } = await matched();
    await taro.answer(id, "approve");

    // Act
    const response = await taro.answer(id, "decline");

    // Assert
    expect(response.headers.get("Location")).toBe(path);
    expect(await taro.page(path)).toContain("承認しました");
  });

  it("関係のない人がURLを開いたり返事を送ったりした時、内容が分からず提案も変わらないこと", async () => {
    // Arrange
    const { taro, id, path } = await matched();
    const stranger = await member("stranger");

    // Act
    const response = await stranger.open(path);
    await stranger.answer(id, "decline");

    // Assert
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("時計");
    expect(await taro.page(path)).toContain("あなたの返事待ち");
  });

  it.each([
    {
      name: "外部サイトから送った",
      decision: "approve",
      from: "https://evil.example",
      status: 403,
    },
    { name: "決められた値ではない", decision: "maybe", from: origin, status: 400 },
  ])("返事が$name時、提案が変わらないこと", async ({ decision, from, status }) => {
    // Arrange
    const { taro, id, path } = await matched();

    // Act
    const response = await taro.answer(id, decision, from);

    // Assert
    expect(response.status).toBe(status);
    expect(await taro.page(path)).toContain("あなたの返事待ち");
  });

  it("提案がない時、次にすることが分かること", async () => {
    // Act
    const page = await (await member("taro")).page();

    // Assert
    expect(page).toContain("いま届いている提案はありません");
    expect(page).toContain('href="/items/swipe"');
  });
});
