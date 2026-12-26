import { test as base, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { connect } from "node:net";
import { migrate } from "drizzle-orm/d1/migrator";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { array, object, parse, string, unknown } from "valibot";
import { fakeGoogle, googleEnv } from "../tests/fake-google.ts";
import { storeItem } from "../tests/stored-item.ts";
import { createDb } from "../src/adapters/outbound/d1/client.ts";

const output = ".cloudflare/output/v1/workers/default";
export const me = "owner-me";
const email = "taro@example.com";

type ItemSeed = {
  title: string;
  owner?: string;
  photo?: string | null;
  tags?: Array<string>;
  // What its owner wants in return. Without it the item is a draft.
  wants?: string | null;
};

// The Worker as it is deployed, with its own database per Playwright worker.
async function startWorker() {
  const google = await fakeGoogle();
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port: 0,
      // Cookies with the __Host- prefix need https, as when deployed.
      https: true,
      modules: true,
      scriptPath: `${output}/bundle/index.js`,
      compatibilityDate: "2026-12-08",
      d1Databases: { DB: "e2e" },
      r2Buckets: ["PHOTOS"],
      bindings: googleEnv,
      async outboundService(request) {
        const { status, json } = await google.fetch(request.url, await request.text());
        return Response.json(json, { status });
      },
      assets: { directory: `${output}/assets`, routerConfig: { has_user_worker: true } },
    }),
  );
  const db = await miniflare.getD1Database("DB");
  await migrate(createDb(db), { migrationsFolder: "./migrations" });
  return { miniflare, db, google, origin: (await miniflare.ready).origin };
}

// Other sites, such as ChatGPT's, are not there for the browser: the Worker answers for them,
// so a test never leaves this machine and still follows a real redirect to another origin.
async function startWeb(origin: string) {
  const proxy = createServer();
  proxy.on("connect", (_, browser) => {
    const worker = connect(Number(new URL(origin).port), "127.0.0.1", () => {
      browser.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      worker.pipe(browser).pipe(worker);
    });
    worker.on("error", () => browser.destroy());
    browser.on("error", () => worker.destroy());
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  return proxy;
}
type Server = Awaited<ReturnType<typeof startWorker>>;

function createWorld({ db, origin, google }: Server, page: Page) {
  return {
    origin,
    async item({ title, owner = me, photo = null, tags = ["雑貨"], wants = "本" }: ItemSeed) {
      const row = await db.prepare("SELECT count(*) AS n FROM items").first<number>("n");
      return storeItem(db, {
        owner,
        title,
        description: `${title}の説明`,
        photo,
        tags,
        state: wants ? "listed" : "draft",
        ...(wants && { wants }),
        createdAt: row ?? 0,
      });
    },
    async captureLink() {
      const token = randomBytes(32).toString("hex");
      await db
        .prepare("INSERT INTO item_captures(digest,owner,draft,expires_at) VALUES (?,?,'{}',?)")
        .bind(createHash("sha256").update(token).digest("hex"), me, Date.now() + 600_000)
        .run();
      return `${origin}/capture/${token}`;
    },
    async uploadedVideos() {
      const { results } = await db.prepare("SELECT id FROM pending_videos").all<{ id: string }>();
      return results.length;
    },
    // Someone who has already signed in with Google.
    async login() {
      const session = randomBytes(32).toString("hex");
      await db.batch([
        db.prepare("INSERT INTO accounts VALUES ('me',?,?,0)").bind(me, email),
        db
          .prepare("INSERT INTO account_sessions VALUES (?,?,?)")
          .bind(createHash("sha256").update(session).digest("hex"), me, Date.now() + 3_600_000),
      ]);
      await page
        .context()
        .addCookies([{ name: "__Host-session", value: session, url: origin, secure: true }]);
    },
    async endSessions() {
      await db.prepare("DELETE FROM account_sessions").run();
    },
    // Google's own screen is not ours to test: choosing an account answers right away.
    // Playwright cannot catch a redirect's target, so the redirect to Google itself is caught.
    async googleAnswers(answer: "approve" | "cancel" = "approve") {
      await page.route(origin + "/login/google*", async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        const url = response.headers().location ?? "";
        const state = new URL(url).searchParams.get("state") ?? "";
        const location =
          answer === "approve"
            ? google.approve(url, { sub: "me", email })
            : `${origin}/login/callback?${new URLSearchParams({ error: "access_denied", state }).toString()}`;
        await route.fulfill({
          contentType: "text/html",
          body: `<meta http-equiv="refresh" content="0;url=${location.replaceAll("&", "&amp;")}">`,
        });
      });
    },
    // An AI that asks to connect. The browser goes back to its address, which `startWeb` answers.
    async ai(redirectUri: string) {
      const verifier = randomBytes(32).toString("hex");
      const registered = await page.request.post(origin + "/oauth/register", {
        data: { redirect_uris: [redirectUri], token_endpoint_auth_method: "none" },
      });
      const { client_id } = parse(object({ client_id: string() }), await registered.json());
      const query = new URLSearchParams({
        response_type: "code",
        client_id,
        redirect_uri: redirectUri,
        state: "s",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
      });
      async function answer() {
        await page.waitForURL((url) => url.href.startsWith(redirectUri));
        return new URL(page.url()).searchParams;
      }
      return {
        authorizeUrl: `${origin}/oauth/authorize?${query.toString()}`,
        answer,
        async token() {
          const response = await page.request.post(origin + "/oauth/token", {
            form: {
              grant_type: "authorization_code",
              code: (await answer()).get("code") ?? "",
              redirect_uri: redirectUri,
              code_verifier: verifier,
              client_id,
            },
          });
          return parse(object({ access_token: string() }), await response.json()).access_token;
        },
        // 0 when the connection is refused.
        async toolCount(token: string) {
          const response = await page.request.post(origin + "/mcp", {
            headers: {
              authorization: "Bearer " + token,
              accept: "application/json, text/event-stream",
            },
            data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
          });
          if (response.status() === 401) {
            return 0;
          }
          const tools = object({ result: object({ tools: array(unknown()) }) });
          return parse(tools, await response.json()).result.tools.length;
        },
      };
    },
    // What the periodic search makes when `wants` of these items line up in a ring.
    async proposal(
      rings: Array<{ owner: string; give: string; receive: string }>,
      approved: Array<string> = [],
    ) {
      const id = randomBytes(32).toString("hex");
      const vote = db.prepare(
        "INSERT INTO participants(proposal,owner,give,receive,reason,matched_tags,decision) VALUES (?,?,?,?,'','[\"雑貨\"]',?)",
      );
      await db.batch([
        db.prepare("INSERT INTO proposals(id,created_at) VALUES (?,?)").bind(id, Date.now()),
        ...rings.map(({ owner, give, receive }) =>
          vote.bind(id, owner, give, receive, approved.includes(owner) ? "approve" : null),
        ),
      ]);
      return id;
    },
    async likes() {
      const { results } = await db
        .prepare("SELECT t.title FROM interests i JOIN items t ON t.id=i.target ORDER BY t.title")
        .all<{ title: string }>();
      return results.map(({ title }) => title);
    },
    async passes() {
      const { results } = await db
        .prepare("SELECT t.title FROM passes p JOIN items t ON t.id=p.target ORDER BY t.title")
        .all<{ title: string }>();
      return results.map(({ title }) => title);
    },
  };
}

export const test = base.extend<
  { world: ReturnType<typeof createWorld>; swipe: ReturnType<typeof createHands> },
  { server: Server; web: string }
>({
  web: [
    async ({ server }, use) => {
      const proxy = await startWeb(server.origin);
      const address = proxy.address();
      await use(typeof address === "object" && address ? `http://127.0.0.1:${address.port}` : "");
      proxy.close();
    },
    { scope: "worker" },
  ],
  proxy: async ({ web }, use) => {
    await use({ server: web, bypass: "127.0.0.1" });
  },
  server: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this pattern.
    async ({}, use) => {
      const server = await startWorker();
      await use(server);
      await server.miniflare.dispose();
    },
    { scope: "worker" },
  ],
  world: async ({ server, page }, use) => {
    await server.db.batch(
      [
        "participants",
        "proposals",
        "passes",
        "interests",
        "account_sessions",
        "accounts",
        "logins",
        "oauth_records",
        "pending_videos",
        "item_captures",
        "items",
      ].map((table) => server.db.prepare(`DELETE FROM ${table}`)),
    );
    await use(createWorld(server, page));
  },
  swipe: async ({ page, world, hasTouch }, use) => {
    await use(createHands(page, world.origin, hasTouch));
  },
});
export { expect };

type Point = { x: number; y: number };

function createHands(page: Page, origin: string, hasTouch: boolean) {
  const top = page.locator("[data-place=top]");
  // Playwright has a real touch input only for Chromium; elsewhere the same finger is
  // described to the page as pointer events, which is all the deck listens to.
  async function pointer() {
    if (!hasTouch) {
      return {
        down: async (at: Point) => {
          await page.mouse.move(at.x, at.y);
          await page.mouse.down();
        },
        move: (at: Point) => page.mouse.move(at.x, at.y),
        up: () => page.mouse.up(),
      };
    }
    if (page.context().browser()?.browserType().name() === "chromium") {
      const cdp = await page.context().newCDPSession(page);
      const send = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Array<Point>) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      return {
        down: (at: Point) => send("touchStart", [at]),
        move: (at: Point) => send("touchMove", [at]),
        up: () => send("touchEnd", []),
      };
    }
    let last: Point = { x: 0, y: 0 };
    const send = (type: string, at: Point) => {
      last = at;
      return page.evaluate(
        ({ type, x, y }) => {
          const target =
            type === "pointerdown" ? document.elementFromPoint(x, y) : document.documentElement;
          target?.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              composed: true,
              pointerId: 7,
              pointerType: "touch",
              isPrimary: true,
              button: type === "pointermove" ? -1 : 0,
              buttons: type === "pointerup" ? 0 : 1,
              clientX: x,
              clientY: y,
            }),
          );
        },
        { type, ...at },
      );
    };
    return {
      down: (at: Point) => send("pointerdown", at),
      move: (at: Point) => send("pointermove", at),
      up: () => send("pointerup", last),
    };
  }

  // Holds the top card and moves it by `x` in small steps, like a finger does.
  async function hold(x: number, { y = 0, steps = 12, grip = 0.3 } = {}) {
    const box = await top.boundingBox();
    if (!box) {
      throw new Error("カードがありません");
    }
    const from = { x: box.x + box.width / 2, y: box.y + box.height * grip };
    const hand = await pointer();
    await hand.down(from);
    for (let step = 1; step <= steps; step++) {
      await hand.move({ x: from.x + (x * step) / steps, y: from.y + (y * step) / steps });
      await page.waitForTimeout(12);
    }
    return {
      async moveTo(next: number) {
        await hand.move({ x: from.x + next, y: from.y + y });
        await page.waitForTimeout(16);
      },
      // A still finger has no speed left to throw with.
      async rest() {
        await page.waitForTimeout(150);
      },
      up: hand.up,
    };
  }
  return {
    top,
    hold,
    async open(item?: string) {
      await page.goto(`${origin}/items/swipe${item ? `?item=${item}` : ""}`);
    },
    async throwCard(x: number, options = {}) {
      const held = await hold(x, options);
      await held.up();
    },
    title: () => top.getByRole("heading"),
  };
}
