import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { services } from "./composition.ts";
import app from "./index.ts";

const d1 = setupTestD1();
function request(path: string, cookie = "", method = "GET") {
  return app.request(path, { method, headers: { cookie } }, { DB: d1.db });
}
async function login(key: string, origin = "https://localhost") {
  return app.request(
    "https://localhost/items",
    {
      method: "POST",
      headers: { origin },
      body: new URLSearchParams({ key }),
    },
    { DB: d1.db },
  );
}
async function member() {
  const keys = await services(d1.db).onboarding.signUp();
  const response = await login(keys.muse);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) {
    throw new Error("ログインできません");
  }
  return { ...keys, cookie };
}

async function add(
  owner: string,
  description: string,
  state = "public",
  photo: string | null = "https://example.org/item.jpg",
) {
  await d1.db
    .prepare(`INSERT INTO items(id,owner,description,photo,tags,criteria,search_text,exchanged)
 VALUES (?,?,?,?,'["雑貨"]',?,?,?)`)
    .bind(
      crypto.randomUUID(),
      owner,
      description,
      photo,
      state === "draft" ? null : '[["希望の品"]]',
      state === "private" || state === "draft" ? null : description + " 雑貨",
      state === "done" ? 1 : 0,
    )
    .run();
}

describe("商品の閲覧", () => {
  it("公開状態の異なる商品がある時、みんなの商品には本人を含む公開中の未交換品だけが表示されること", async () => {
    // Arrange
    const { owner, cookie } = await member();
    await add(owner, "自分の品");
    await add("other", "相手の品<script>");
    await add("other", "秘密の品", "private", "https://example.org/private.jpg");
    await add("other", "交換した品", "done");
    await add("other", "準備中の品", "draft");

    // Act
    const page = await (await request("/items", cookie)).text();

    // Assert
    expect(page).toContain("自分の品");
    expect(page).toContain("相手の品&lt;script&gt;");
    expect(page).not.toMatch(/秘密の品|交換した品|準備中の品|希望の品|private.jpg|<script>/u);
    expect(page).not.toContain(owner);
    expect(page).toContain('src="https://example.org/item.jpg"');
  });
  it("自分の商品を開いた時、本人の全状態の商品と交換条件だけが表示されること", async () => {
    // Arrange
    const { owner, cookie } = await member();
    await add(owner, "秘密の品", "private", "https://example.org/private.jpg");
    await add(owner, "交換した品", "done");
    await add(owner, "準備中の品", "draft");
    await add("other", "相手の品");

    // Act
    const page = await (await request("/items/mine?owner=other", cookie)).text();

    // Assert
    for (const value of [
      'src="https://example.org/private.jpg"',
      "秘密の品",
      "検索非公開",
      "希望の品",
      "交換した品",
      "交換済み",
      "準備中の品",
      "条件未設定",
    ]) {
      expect(page).toContain(value);
    }
    expect(page).not.toContain("相手の品");
  });
  it("画像のない既存商品を開いた時、説明と画像未登録の表示が残ること", async () => {
    // Arrange
    const { owner, cookie } = await member();
    await add(owner, "古い商品", "public", null);

    // Act
    const page = await (await request("/items", cookie)).text();

    // Assert
    expect(page).toContain("古い商品");
    expect(page).toContain("画像未登録");
    expect(page).not.toContain("<img");
  });
  it("検索結果が12件を超える時、次ページに残りの一致商品が表示されること", async () => {
    // Arrange
    const { cookie } = await member();
    for (let i = 0; i < 13; i++) {
      await add("other", "book" + i);
    }
    await add("other", "時計");

    // Act
    const first = await (await request("/items?q=BOOK", cookie)).text();
    const next = await (await request("/items?q=BOOK&offset=12", cookie)).text();

    // Assert
    expect(first.match(/<article>/gu)).toHaveLength(12);
    expect(first).toContain("q=BOOK&amp;offset=12");
    expect(next.match(/<article>/gu)).toHaveLength(1);
    expect(next).not.toMatch(/時計|次のページ/u);
  });
});

describe("一覧の閲覧セッション", () => {
  it("接続URLでログインした時、鍵を含まない閲覧専用Cookieが発行されること", async () => {
    // Arrange
    const { chatgpt } = await services(d1.db).onboarding.signUp();

    // Act
    const response = await login("https://localhost/mcp/" + chatgpt);

    // Assert
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/items");
    const cookie = response.headers.get("set-cookie");
    expect(cookie).not.toContain(chatgpt);
    for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/items", "Max-Age=1800"]) {
      expect(cookie).toContain(attr);
    }
  });
  it.each(["/items", "/items/mine"])(
    "%s を未認証で開いた時、ログイン画面が表示されること",
    async (path) => {
      // Arrange
      await add("other", "登録品");

      // Act
      const response = await request(path);

      // Assert
      expect(response.headers.get("cache-control")).toBe("no-store");
      const page = await response.text();
      expect(page).toContain("ログイン");
      expect(page).not.toContain("登録品");
    },
  );
  it("未登録の鍵を送信した時、閲覧用Cookieが発行されないこと", async () => {
    // Arrange
    const key = "a".repeat(64);

    // Act
    const response = await login(key);

    // Assert
    expect(response.status).toBe(401);
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(await response.text()).not.toContain(key);
  });
  it("外部サイトからログインを試みた時、拒否されること", async () => {
    // Arrange
    const { muse } = await services(d1.db).onboarding.signUp();

    // Act
    const response = await login(muse, "https://example.org");

    // Assert
    expect(response.status).toBe(403);
    expect(response.headers.has("set-cookie")).toBe(false);
  });
  it.each(["ログアウト", "鍵の失効", "期限切れ"])(
    "%s の後に同じCookieでアクセスした時、再ログインが必要になること",
    async (reason) => {
      // Arrange
      const { cookie } = await member();
      if (reason === "ログアウト") {
        await request("/items/logout", cookie, "POST");
      }
      if (reason === "鍵の失効") {
        await d1.db.prepare("DELETE FROM invitations").run();
      }
      if (reason === "期限切れ") {
        await d1.db.prepare("UPDATE item_sessions SET expires_at=0").run();
      }

      // Act
      const response = await request("/items/mine", cookie);

      // Assert
      expect(await response.text()).toContain("ログイン");
    },
  );
});
