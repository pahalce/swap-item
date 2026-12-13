import { describe, expect, it } from "vite-plus/test";

import { setupTestD1 } from "../tests/d1.ts";
import app from "./index.ts";

const d1 = setupTestD1();
const ORIGIN = "http://localhost";

async function invite(owner: string, expiresAt = Date.now() + 60_000) {
  const code = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  await d1.db
    .prepare("INSERT INTO onboardings(digest,owner,expires_at) VALUES (?,?,?)")
    .bind(new Uint8Array(digest).toHex(), owner, expiresAt)
    .run();
  return `/welcome/${code}`;
}

function open(path: string) {
  return app.request(path, {}, { DB: d1.db });
}

function issue(path: string, origin = ORIGIN) {
  return app.request(path, { method: "POST", headers: { Origin: origin } }, { DB: d1.db });
}

function copied(page: string, id: string) {
  const value = page.match(new RegExp(`id="${id}" value="([^"]+)"`, "u"))?.[1];
  if (!value) {
    throw new Error(`${id} is not on the page`);
  }
  return value;
}

function callTool(path: string, headers: Record<string, string>, name: string, args = {}) {
  return app.request(
    path,
    {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    },
    { DB: d1.db },
  );
}

async function keyCount() {
  return d1.db.prepare("SELECT count(*) AS n FROM invitations").first<number>("n");
}

describe("招待リンクからのオンボーディング", () => {
  it("招待リンクで鍵を発行した時、ChatGPT用URLとMuse用の鍵のどちらでも同じ品物を扱えること", async () => {
    // Arrange
    const path = await invite("owner-a");
    const welcome = await open(path);

    // Act
    const response = await issue(path);

    // Assert
    expect(welcome.status).toBe(200);
    expect(await welcome.text()).toContain('<form method="post">');
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const page = await response.text();
    const chatgpt = new URL(copied(page, "chatgpt"));
    const museUrl = new URL(copied(page, "muse-url"));
    const museKey = copied(page, "muse-key");
    expect(chatgpt.pathname).toMatch(/^\/mcp\/[a-f0-9]{64}$/u);
    expect(museUrl.pathname).toBe("/mcp");
    expect(page).toContain(`${ORIGIN}/openapi.json`);
    expect(page).toContain("owner-a");
    await callTool(chatgpt.pathname, {}, "register_item", {
      description: "文庫本",
      photo: "https://example.org/book.jpg",
      tags: ["本"],
    });
    const listed = await callTool("/mcp", { Authorization: `Bearer ${museKey}` }, "list_items");
    expect(JSON.stringify(await listed.json())).toContain("文庫本");
  });

  it("発行済みの招待リンクを再び使った時、無効の案内を返し鍵を追加しないこと", async () => {
    // Arrange
    const path = await invite("owner-a");
    await issue(path);

    // Act
    const reopened = await open(path);
    const reissued = await issue(path);

    // Assert
    expect(reopened.status).toBe(404);
    expect(reissued.status).toBe(410);
    expect(await reissued.text()).toContain("この招待リンクは使えません");
    expect(await keyCount()).toBe(2);
  });

  it("有効期限を過ぎた招待リンクを使った時、鍵を発行しないこと", async () => {
    // Arrange
    const path = await invite("owner-a", Date.now() - 1);

    // Act
    const opened = await open(path);
    const issued = await issue(path);

    // Assert
    expect(opened.status).toBe(404);
    expect(issued.status).toBe(410);
    expect(await keyCount()).toBe(0);
  });

  it("別のオリジンから発行を要求された時、403を返し招待リンクを使える状態に保つこと", async () => {
    // Arrange
    const path = await invite("owner-a");

    // Act
    const response = await issue(path, "https://attacker.example");

    // Assert
    expect(response.status).toBe(403);
    expect((await open(path)).status).toBe(200);
    expect(await keyCount()).toBe(0);
  });

  it("同じ招待リンクで同時に発行した時、片方だけが鍵を受け取ること", async () => {
    // Arrange
    const path = await invite("owner-a");

    // Act
    const responses = await Promise.all([issue(path), issue(path)]);

    // Assert
    expect(responses.map((response) => response.status).toSorted((a, b) => a - b)).toEqual([
      200, 410,
    ]);
    expect(await keyCount()).toBe(2);
  });

  it("形式が不正な招待リンクを開いた時、無効の案内を返すこと", async () => {
    // Act
    const response = await open("/welcome/not-a-code");

    // Assert
    expect(response.status).toBe(404);
  });
});

describe("使い方ガイド", () => {
  it("トップページを開いた時、使い方ガイドへ転送すること", async () => {
    // Act
    const response = await open("/");

    // Assert
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/guide");
  });

  it("鍵発行用の /start をブラウザで開いた時、使い方ガイドへ転送し鍵を発行しないこと", async () => {
    // Act
    const response = await open("/start");

    // Assert
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/guide");
    const { results } = await d1.db.prepare("SELECT 1 FROM invitations").all();
    expect(results).toEqual([]);
  });

  it("使い方ガイドを開いた時、鍵を含まずにChatGPTとMuseの接続手順を表示すること", async () => {
    // Act
    const response = await open("/guide");

    // Assert
    expect(response.status).toBe(200);
    const page = await response.text();
    expect(page).toContain("ChatGPTで使う");
    expect(page).toContain("Museで使う");
    expect(copied(page, "muse-url")).toBe(`${ORIGIN}/mcp`);
    expect(page).not.toMatch(/[a-f0-9]{64}/u);
  });
});

function start(origin = ORIGIN) {
  return app.request("/start", { method: "POST", headers: { Origin: origin } }, { DB: d1.db });
}

function ownerOf(page: string) {
  return page.match(/利用者ID: <code>([^<]+)<\/code>/u)?.[1];
}

describe("招待なしで利用を始める", () => {
  it("使い方ガイドから利用を始めた時、発行された鍵でMCPを使えること", async () => {
    // Arrange
    const guide = await (await open("/guide")).text();

    // Act
    const response = await start();

    // Assert
    expect(guide).toContain('action="/start"');
    expect(response.status).toBe(200);
    const page = await response.text();
    const chatgpt = new URL(copied(page, "chatgpt"));
    await callTool(chatgpt.pathname, {}, "register_item", {
      description: "文庫本",
      photo: "https://example.org/book.jpg",
      tags: ["本"],
    });
    const listed = await callTool(
      "/mcp",
      { Authorization: `Bearer ${copied(page, "muse-key")}` },
      "list_items",
    );
    expect(JSON.stringify(await listed.json())).toContain("文庫本");
  });

  it("2回利用を始めた時、それぞれ別の利用者として登録されること", async () => {
    // Arrange
    const first = await (await start()).text();
    await callTool(new URL(copied(first, "chatgpt")).pathname, {}, "register_item", {
      description: "文庫本",
      photo: "https://example.org/book.jpg",
      tags: ["本"],
    });

    // Act
    const second = await (await start()).text();

    // Assert
    expect(ownerOf(first)).toMatch(/^[0-9a-f-]{36}$/u);
    expect(ownerOf(second)).not.toBe(ownerOf(first));
    const listed = await callTool(
      "/mcp",
      { Authorization: `Bearer ${copied(second, "muse-key")}` },
      "list_items",
    );
    expect(JSON.stringify(await listed.json())).not.toContain("文庫本");
  });

  it("フォームのあるページを開いた時、同一オリジンへのPOSTでOriginを送らせ、他オリジンへはRefererを漏らさないこと", async () => {
    // Act
    const guide = await open("/guide");
    const welcome = await open(await invite("owner-a"));

    // Assert
    // no-referrer だとブラウザはフォームPOSTで `Origin: null` を送り、403になってしまう。
    expect(guide.headers.get("Referrer-Policy")).toBe("same-origin");
    expect(welcome.headers.get("Referrer-Policy")).toBe("same-origin");
  });

  it("Origin: null で利用開始を要求された時、403を返すこと", async () => {
    // Act
    const response = await start("null");

    // Assert
    expect(response.status).toBe(403);
  });

  it("別のオリジンから利用開始を要求された時、403を返し鍵を発行しないこと", async () => {
    // Act
    const response = await start("https://attacker.example");

    // Assert
    expect(response.status).toBe(403);
    expect(await keyCount()).toBe(0);
  });
});
