import { test as base, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { connect } from "node:net";
import { migrate } from "drizzle-orm/d1/migrator";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { array, number, object, optional, parse, string, unknown } from "valibot";
import { fakeGoogle, googleEnv } from "../tests/fake-google.ts";
import { storeItem } from "../tests/stored-item.ts";
import { videoBytes } from "../tests/video-bytes.ts";
import { createDb } from "../src/adapters/outbound/d1/client.ts";

const output = ".cloudflare/output/v1/workers/default";
const compatibility = object({
  compatibilityDate: string(),
  compatibilityFlags: optional(array(string()), []),
});
export const me = "owner-me";
const email = "taro@example.com";

type ItemSeed = {
  title: string;
  owner?: string;
  description?: string;
  photo?: string | null;
  filmed?: Filmed | null;
};
type FilePayload = { name: string; mimeType: string; buffer: Buffer };
type Filmed = { id: string; still: boolean };

export const redThenBlue: FilePayload = {
  name: "film.webm",
  mimeType: "video/webm",
  buffer: readFileSync(new URL("red-then-blue.webm", import.meta.url)),
};
export const eightSeconds: FilePayload = {
  name: "film.webm",
  mimeType: "video/webm",
  buffer: readFileSync(new URL("../web/screens/swipe/eight-seconds.webm", import.meta.url)),
};
export const headerOnlyVideo: FilePayload = {
  name: "film.mp4",
  mimeType: "video/mp4",
  buffer: Buffer.from(videoBytes),
};

function bundledModules() {
  const entry = "index.js";
  const others = readdirSync(`${output}/bundle`, { recursive: true, encoding: "utf8" }).filter(
    (path) => path.endsWith(".js") && path !== entry,
  );
  return [entry, ...others].map((path) => ({
    type: "ESModule" as const,
    path: `${output}/bundle/${path}`,
  }));
}

function builtCompatibility() {
  return parse(compatibility, JSON.parse(readFileSync(`${output}/worker.config.json`, "utf8")));
}

async function startWorker() {
  const google = await fakeGoogle();
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port: 0,
      https: true,
      modulesRoot: `${output}/bundle`,
      modules: bundledModules(),
      ...builtCompatibility(),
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

async function startProxyAnsweringAllSites(origin: string) {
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
  const captureLink = async () => {
    const token = randomBytes(32).toString("hex");
    await db
      .prepare("INSERT INTO item_captures(digest,owner,draft,expires_at) VALUES (?,?,'{}',?)")
      .bind(createHash("sha256").update(token).digest("hex"), me, Date.now() + 600_000)
      .run();
    return `${origin}/capture/${token}`;
  };
  return {
    origin,
    captureLink,
    async film(video: FilePayload): Promise<Filmed> {
      const link = await captureLink();
      const camera = await page.context().newPage();
      await camera.goto(link);
      await expect(camera.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
      await camera.locator("#file").setInputFiles(video);
      await camera.getByRole("button", { name: "送る" }).click();
      await expect(camera.getByRole("heading", { name: "撮影できました" })).toBeVisible();
      await camera.close();
      const token = link.slice(link.lastIndexOf("/") + 1);
      const uploaded = await db
        .prepare("SELECT id,still FROM pending_videos WHERE capture=?")
        .bind(createHash("sha256").update(token).digest("hex"))
        .first();
      const { id, still } = parse(object({ id: string(), still: number() }), uploaded);
      return { id, still: still === 1 };
    },
    async item({
      title,
      owner = me,
      description = `${title}の説明`,
      filmed = null,
      photo = filmed?.still ? `/items/photos/${filmed.id}` : null,
    }: ItemSeed) {
      const row = await db.prepare("SELECT count(*) AS n FROM items").first<number>("n");
      return storeItem(db, {
        ...(filmed && { id: filmed.id, video: `/items/videos/${filmed.id}` }),
        owner,
        title,
        description,
        photo,
        tags: ["雑貨"],
        createdAt: row ?? 0,
      });
    },
    async uploadedVideos() {
      const { results } = await db.prepare("SELECT id FROM pending_videos").all<{ id: string }>();
      return results.length;
    },
    async expireCaptureLinks() {
      await db.prepare("UPDATE item_captures SET expires_at=0").run();
    },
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
    async skipGoogleScreen(answer: "approve" | "cancel" = "approve") {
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
        async toolCount(token: string) {
          const response = await page.request.post(origin + "/mcp", {
            headers: {
              authorization: "Bearer " + token,
              accept: "application/json, text/event-stream",
            },
            data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
          });
          const connectionRefused = response.status() === 401;
          if (connectionRefused) {
            return 0;
          }
          const tools = object({ result: object({ tools: array(unknown()) }) });
          return parse(tools, await response.json()).result.tools.length;
        },
      };
    },
    async match(give: string, receive: string, approved: Array<string> = []) {
      const members = [
        { owner: me, give, receive },
        { owner: "b", give: receive, receive: give },
      ];
      const id = randomBytes(32).toString("hex");
      const vote = db.prepare(
        "INSERT INTO participants(proposal,owner,give,receive,decision) VALUES (?,?,?,?,?)",
      );
      await db.batch([
        db.prepare("INSERT INTO proposals(id,created_at) VALUES (?,?)").bind(id, Date.now()),
        ...members.map(({ owner, give, receive }) =>
          vote.bind(id, owner, give, receive, approved.includes(owner) ? "approve" : null),
        ),
      ]);
      return id;
    },
    async like(give: string, target: string) {
      await db
        .prepare("INSERT INTO interests(id,give,target) VALUES (?,?,?)")
        .bind(randomBytes(32).toString("hex"), give, target)
        .run();
    },
    async hide(item: string) {
      await db.prepare("UPDATE items SET search_text=NULL WHERE id=?").bind(item).run();
    },
    async cancel(proposal: string) {
      await db.prepare("UPDATE proposals SET status='cancelled' WHERE id=?").bind(proposal).run();
    },
    async declineAll(owner: string) {
      await db.batch([
        db
          .prepare(
            "UPDATE proposals SET status='declined' WHERE id IN (SELECT proposal FROM participants WHERE owner=?)",
          )
          .bind(owner),
        db.prepare("UPDATE participants SET decision='decline' WHERE owner=?").bind(owner),
      ]);
    },
    async approve(proposal: string, owner: string) {
      await db
        .prepare("UPDATE participants SET decision='approve' WHERE proposal=? AND owner=?")
        .bind(proposal, owner)
        .run();
    },
    async likes() {
      const { results } = await db
        .prepare(
          "SELECT t.title FROM interests i JOIN items g ON g.id=i.give JOIN items t ON t.id=i.target WHERE g.owner=? ORDER BY t.title",
        )
        .bind(me)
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

export type World = ReturnType<typeof createWorld>;

export async function matchesAndLikes(world: World, { unanswered, likes }: HeaderCounts) {
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  for (let match = 0; match < unanswered; match++) {
    await world.match(book, kettle);
  }
  for (let like = 0; like < likes; like++) {
    await world.like(book, await world.item({ title: `品${like}`, owner: "b" }));
  }
}

export const test = base.extend<
  { world: World; swipe: ReturnType<typeof createHands> },
  { server: Server; web: string }
>({
  web: [
    async ({ server }, use) => {
      const proxy = await startProxyAnsweringAllSites(server.origin);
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

type HeaderCounts = { unanswered: number; likes: number };

const untilNoSpeedIsLeftMs = 150;
const minTouchHeight = 44;
const hiddenTextWidth = (part: Element) => part.scrollWidth - part.clientWidth;

function createHands(page: Page, origin: string, hasTouch: boolean) {
  const top = page.locator("[data-place=top]");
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
    const sendTouchAsPointerEvent = (type: string, at: Point) => {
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
      down: (at: Point) => sendTouchAsPointerEvent("pointerdown", at),
      move: (at: Point) => sendTouchAsPointerEvent("pointermove", at),
      up: () => sendTouchAsPointerEvent("pointerup", last),
    };
  }

  async function pointOnCard(): Promise<Point> {
    const box = await top.boundingBox();
    if (!box) {
      throw new Error("カードがありません");
    }
    return { x: box.x + box.width / 2, y: box.y + box.height * 0.3 };
  }

  async function hold(x: number, { y = 0, steps = 12 } = {}) {
    const from = await pointOnCard();
    const hand = await pointer();
    await hand.down(from);
    for (let step = 1; step <= steps; step++) {
      await hand.move({ x: from.x + (x * step) / steps, y: from.y + (y * step) / steps });
      await page.waitForTimeout(12);
    }
    return {
      async rest() {
        await page.waitForTimeout(untilNoSpeedIsLeftMs);
      },
      up: hand.up,
    };
  }
  return {
    top,
    hold,
    async open() {
      await page.goto(`${origin}/items/swipe`);
      await expect(top).toBeVisible();
      await expect(page.locator("[aria-label='ほしい品を選ぶカード']:not([inert])")).toBeVisible();
    },
    async throwCard(x: number) {
      const held = await hold(x);
      await held.up();
    },
    async scrollFromCard(distance: number) {
      const held = await hold(0, { y: -distance });
      await held.up();
    },
    async spreadFingersOnCard() {
      const center = await pointOnCard();
      const cdp = await page.context().newCDPSession(page);
      const fingers = (apart: number) =>
        [-apart, apart].map((dx, id) => ({ x: center.x + dx, y: center.y, id }));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(20) });
      for (let apart = 25; apart <= 80; apart += 5) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: fingers(apart),
        });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    },
    title: () => top.getByRole("heading"),
    async expectWholeHeader({ unanswered, likes }: HeaderCounts) {
      const header = page.getByRole("banner");
      const matches = header.getByRole("link", { name: "マッチ" });
      const wanted = header.getByRole("button", { name: `ほしい ${likes}件` });
      const controls = [
        header.getByRole("link", { name: "スワイプ" }),
        matches,
        header.getByRole("link", { name: "さがす" }),
        header.getByRole("link", { name: "自分の品" }),
        wanted,
      ];
      const counts = [
        matches.getByText(String(unanswered), { exact: true }),
        wanted.getByText(String(likes), { exact: true }),
      ];
      for (const part of [...controls, ...counts]) {
        await expect(part).toBeInViewport({ ratio: 1 });
        await expect.poll(() => part.evaluate(hiddenTextWidth)).toBe(0);
      }
      for (const control of controls) {
        const box = await control.boundingBox();
        expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(minTouchHeight);
      }
    },
  };
}
