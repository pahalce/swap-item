import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { services } from "./composition.ts";
import app from "./index.ts";

const d1 = setupTestD1();
function request(path: string, cookie = "", method = "GET") {
  return app.request(path, { method, headers: { cookie } }, { DB: d1.db, PHOTOS: d1.photos });
}
async function login(key: string, origin = "https://localhost") {
  return app.request(
    "https://localhost/items",
    {
      method: "POST",
      headers: { origin },
      body: new URLSearchParams({ key }),
    },
    { DB: d1.db, PHOTOS: d1.photos },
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
  it("接続URLでログインした時、鍵を含まないセッションCookieが発行されること", async () => {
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

function upload(
  cookie: string,
  bytes: Uint8Array<ArrayBuffer>,
  fields: Record<string, string> = {},
) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    body.set(name, value);
  }
  body.set("tags", "本 文庫本");
  body.set("photo", new Blob([bytes], { type: "image/png" }), "book.png");
  return app.request(
    "/items/upload",
    { method: "POST", headers: { cookie }, body },
    { DB: d1.db, PHOTOS: d1.photos },
  );
}

describe("商品写真のアップロード", () => {
  const png = Uint8Array.fromBase64(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  );
  it("希望メモと希望タグを付けて公開した時、メモは本人だけに表示されること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();
    const preference = "高価なものなら相談したい";

    // Act
    const response = await upload(owner.cookie, png, {
      preference,
      wanted: "洗濯機 冷蔵庫",
      publish: "yes",
    });
    const mine = await (
      await request(response.headers.get("location") ?? "/", owner.cookie)
    ).text();
    const catalog = await (await request("/items", other.cookie)).text();

    // Assert
    expect(response.status).toBe(303);
    expect(mine).toContain("を探索対象に登録しました");
    expect(mine).toContain(preference);
    expect(mine).toContain("冷蔵庫 または 洗濯機");
    expect(catalog).toContain("文庫本");
    expect(catalog).not.toContain(preference);
  });
  it("希望メモだけで登録した時、下書きとして本人の定期報告に反映されること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();
    await upload(owner.cookie, png, { preference: "洗濯機が気になる" });

    // Act
    await services(d1.db).findExchanges();
    const report = await (await request("/items/report", owner.cookie)).text();
    const unrelated = await (await request("/items/report", other.cookie)).text();

    // Assert
    expect(report).toContain("条件未設定の品は探索が始まっていません");
    expect(unrelated).toContain("初回の集計を待っています");
    expect((await request("/items/report")).status).toBe(401);
  });
  it("写真付きで登録した時、本人だけが非公開の写真を閲覧できること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();

    // Act
    const response = await upload(owner.cookie, png);
    const page = await (await request("/items/mine", owner.cookie)).text();
    const path = page.match(/src="(\/items\/photos\/[^"]+)"/u)?.[1] ?? "/";
    const photo = await request(path, owner.cookie);
    const denied = await request(path, other.cookie);
    const stored = await d1.photos.get(path.slice("/items/photos/".length));

    // Assert
    expect(response.status).toBe(303);
    expect(photo.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(png);
    expect(denied.status).toBe(404);
    expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(png);
  });
  it("登録上限に達した時、R2に写真が残らないこと", async () => {
    // Arrange
    const { owner, cookie } = await member();
    for (let i = 0; i < 20; i++) {
      await add(owner, String(i));
    }
    const before = await d1.photos.list();

    // Act
    const response = await upload(cookie, png);

    // Assert
    expect(response.status).toBe(400);
    expect((await d1.photos.list()).objects.map((o) => o.key)).toEqual(
      before.objects.map((o) => o.key),
    );
  });
  it("商品を検索公開した時、他の登録者も写真を閲覧できること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();
    await upload(owner.cookie, png);
    const actions = await services(d1.db).authenticate(owner.muse);
    const item = (await actions!.listItems())[0]!;
    await actions!.setConditions({ itemId: item.id, alternatives: [["時計"]] });

    // Act
    const photo = await request(item.photo!, other.cookie);

    // Assert
    expect(photo.status).toBe(200);
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(png);
  });
  it("写真付きの商品をAIから削除した時、R2の写真も削除され閲覧できなくなること", async () => {
    // Arrange
    const owner = await member();
    await upload(owner.cookie, png);
    const item = (await (await services(d1.db).authenticate(owner.muse))!.listItems())[0]!;

    // Act
    const response = await app.request(
      "/api/remove_item",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + owner.muse, "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id }),
      },
      { DB: d1.db, PHOTOS: d1.photos },
    );

    // Assert
    expect(await response.json()).toEqual({ id: item.id, removed: true });
    expect(await d1.photos.get(item.photo!.slice("/items/photos/".length))).toBeNull();
    expect((await request(item.photo!, owner.cookie)).status).toBe(404);
  });
  it.each([
    ["偽装したPNG", new Uint8Array([1, 2])],
    ["1 MBを超える写真", new Uint8Array(1_000_001)],
  ] as const)("%sを送信した時、登録を拒否すること", async (_, bytes) => {
    // Arrange
    const { cookie } = await member();

    // Act
    const response = await upload(cookie, bytes);

    // Assert
    expect(response.status).toBe(400);
  });
});
