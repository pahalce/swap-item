import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { googleEnv } from "../tests/fake-google.ts";
import { cookies, origin, setupGoogle } from "../tests/google.ts";
import app from "../tests/app.ts";
import { handover } from "../web/handover.ts";

const d1 = setupTestD1();
const google = setupGoogle();
const env = () => ({ DB: d1.db, PHOTOS: d1.photos, ...googleEnv });

function open(path: string, cookie = "") {
  return app.request(new URL(path, origin).href, { headers: { Cookie: cookie } }, env());
}
function logout(cookie: string, from = origin) {
  const headers = { Cookie: cookie, Origin: from };
  return app.request(origin + "/logout", { method: "POST", headers }, env());
}
async function start(returnTo = "/items/mine") {
  const response = await open("/login/google?" + new URLSearchParams({ return: returnTo }));
  return { googleUrl: response.headers.get("Location") ?? "", cookie: cookies(response) };
}
const ownerCount = () => d1.db.prepare("SELECT count(*) AS n FROM accounts").first<number>("n");

describe("Googleでのログイン", () => {
  it("初めてログインした時、利用者が作られ、開こうとしていたページへ戻ること", async () => {
    const { googleUrl, cookie } = await start("/items/swipe?item=abc");

    const response = await open(google.approve(googleUrl), cookie);

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/items/swipe?item=abc");
    const session = response.headers.getSetCookie().find((value) => value.includes("session="));
    for (const attribute of [
      "__Host-session=",
      "Max-Age=2592000",
      "Path=/",
      "HttpOnly",
      "Secure",
      "SameSite=Lax",
    ]) {
      expect(session).toContain(attribute);
    }
    expect(await (await open("/account", cookies(response))).text()).toContain("taro@example.com");
    expect(await ownerCount()).toBe(1);
  });

  it("同じGoogleアカウントで再びログインした時、メールアドレスが変わっていても同じ商品が見えること", async () => {
    await google.signIn(env());
    await d1.db
      .prepare(
        "INSERT INTO items(id,owner,title,tags) SELECT 'x',owner,'文庫本','[\"本\"]' FROM accounts",
      )
      .run();
    const { googleUrl, cookie } = await start();

    const response = await open(google.approve(googleUrl, { email: "new@example.com" }), cookie);

    expect(await (await open("/items/mine", cookies(response))).text()).toContain("文庫本");
    expect(await (await open("/account", cookies(response))).text()).toContain("new@example.com");
    expect(await ownerCount()).toBe(1);
  });

  it.each([
    ["別の接続試行の応答", { nonce: "other" }],
    ["別の発行者", { iss: "https://evil.example" }],
    ["別のアプリ宛て", { aud: "other-client" }],
    ["期限切れ", { exp: 1 }],
  ])("Googleの応答が%sの時、ログインできないこと", async (_, claims) => {
    const { googleUrl, cookie } = await start();

    const response = await open(google.approve(googleUrl, claims), cookie);

    expect(response.status).toBe(502);
    expect(await response.text()).toContain("Googleでログインできませんでした");
    expect(cookies(response)).toBe("");
    expect(await ownerCount()).toBe(0);
  });

  it("署名がGoogleの鍵によるものでない時、ログインできないこと", async () => {
    const { googleUrl, cookie } = await start();

    const response = await open(google.approve(googleUrl, {}, { forged: true }), cookie);

    expect(response.status).toBe(502);
    expect(await ownerCount()).toBe(0);
  });

  it("ログインを始めたブラウザではない時、応答のURLを開いてもログインできないこと", async () => {
    const { googleUrl } = await start();

    const response = await open(google.approve(googleUrl));

    expect(response.status).toBe(400);
    expect(await response.text()).toContain("もう一度お試しください");
    expect(await ownerCount()).toBe(0);
  });

  it("使用済みの応答のURLをもう一度開いた時、ログインし直す案内が出ること", async () => {
    const { googleUrl, cookie } = await start();
    const back = google.approve(googleUrl);
    await open(back, cookie);

    const response = await open(back, cookie);

    expect(response.status).toBe(400);
    expect(cookies(response)).toBe("");
  });

  it("10分を過ぎてから戻った時、ログインし直す案内が出ること", async () => {
    const { googleUrl, cookie } = await start();
    await d1.db.prepare("UPDATE logins SET expires_at=expires_at-600000").run();

    const response = await open(google.approve(googleUrl), cookie);

    expect(response.status).toBe(400);
    expect(await ownerCount()).toBe(0);
  });

  it("2つのタブで同時に始めた時、どちらからでもログインできること", async () => {
    const first = await start("/items");
    const second = await start("/items/mine");
    const cookie = [first.cookie, second.cookie].join("; ");

    const responses = await Promise.all([
      open(google.approve(first.googleUrl), cookie),
      open(google.approve(second.googleUrl), cookie),
    ]);

    expect(responses.map((response) => response.headers.get("Location"))).toEqual([
      "/items",
      "/items/mine",
    ]);
  });

  it("Googleの画面で中止した時、元のページへのログインをやり直せること", async () => {
    const { googleUrl, cookie } = await start("/items/abc");
    const state = new URL(googleUrl).searchParams.get("state") ?? "";

    const response = await open(
      "/login/callback?" + new URLSearchParams({ error: "access_denied", state }),
      cookie,
    );

    const page = await response.text();
    expect(page).toContain("中止しました");
    expect(page).toContain("return=%2Fitems%2Fabc");
  });

  it.each(["https://evil.example/", "//evil.example", String.raw`/\evil.example`, "items"])(
    "戻り先に %s を指定した時、外部へ転送せず商品一覧へ戻ること",
    async (returnTo) => {
      const { googleUrl, cookie } = await start(returnTo);

      const response = await open(google.approve(googleUrl), cookie);

      expect(response.headers.get("Location")).toBe("/items");
    },
  );
});

describe("ログイン画面", () => {
  it.each(["/items", "/items/mine", "/items/swipe?item=abc", "/items/abc", "/account"])(
    "未ログインで %s を開いた時、ログイン後に同じページへ戻るボタンが出ること",
    async (path) => {
      const response = await open(path);

      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
      expect(await response.text()).toContain(
        "/login/google?" + new URLSearchParams({ return: path }),
      );
    },
  );
});

describe("カメラとマイクの利用", () => {
  it("撮影以外のページを開いた時、どちらも使えないこと", async () => {
    const response = await open("/items");

    expect(response.headers.get("Permissions-Policy")).toBe(
      "camera=(), geolocation=(), microphone=()",
    );
  });
});

describe("使い方", () => {
  it("トップを開いた時、使い方へ移り、つなぐURLとログインのボタンが出ること", async () => {
    const top = await open("/");
    const page = await (await open(top.headers.get("Location") ?? "")).text();

    expect(page).toContain(`value="${origin}/mcp"`);
    expect(page).toContain(`URL: ${origin}/mcp\n`);
    expect(page).toContain(`codex mcp add swap-item --url ${origin}/mcp`);
    expect(page).toContain('href="/login"');
  });

  it("Claudeに追加するリンクが、名前とURLを入力した画面を開くこと", async () => {
    const page = await (await open("/guide")).text();

    const link = /href="([^"]+modal=add-custom-connector[^"]*)"/u.exec(page)?.[1] ?? "";
    const { searchParams } = new URL(link.replaceAll("&amp;", "&"));
    expect(searchParams.get("connectorName")).toBe("swap-item");
    expect(searchParams.get("connectorUrl")).toBe(`${origin}/mcp`);
  });

  it("上から読んだ時、出品の手順より前に、受け渡しができるかが分かること", async () => {
    const page = await (await open("/guide")).text();

    const listing = page.indexOf("出品する</h2>");
    expect(page.slice(0, listing)).toContain(handover);
    expect(listing).toBeGreaterThan(0);
  });

  it("ログインした人が開いた時、ログインを求めず自分の画面へ進めること", async () => {
    const cookie = await google.signIn(env());

    const page = await (await open("/guide", cookie)).text();

    expect(page).toContain("ログイン済みです");
    expect(page).toContain('href="/items/mine"');
    expect(page).not.toContain('href="/login"');
  });
});

describe("ログアウト", () => {
  it("ログアウトした時、同じCookieでは開けなくなること", async () => {
    const cookie = await google.signIn(env());

    const response = await logout(cookie);

    expect(response.headers.get("Location")).toBe("/login");
    expect(await (await open("/account", cookie)).text()).toContain("Googleでログイン");
  });

  it("ログアウトした時、端末に残ったページを消すようブラウザに伝えること", async () => {
    const cookie = await google.signIn(env());

    const response = await logout(cookie);

    expect(response.headers.get("Clear-Site-Data")).toBe('"cache"');
  });

  it("ログインから30日が過ぎた時、再びログインを求められること", async () => {
    const cookie = await google.signIn(env());
    await d1.db.prepare("UPDATE account_sessions SET expires_at=expires_at-2592000000").run();

    const page = await (await open("/items/mine", cookie)).text();

    expect(page).toContain("Googleでログイン");
  });

  it("外部サイトからログアウトを要求された時、ログインしたままになること", async () => {
    const cookie = await google.signIn(env());

    const response = await logout(cookie, "https://evil.example");

    expect(response.status).toBe(403);
    expect(await (await open("/account", cookie)).text()).toContain("ログイン中");
  });
});
