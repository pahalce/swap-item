import { streamVideo, uploadVideo } from "./edge/video.ts";
import { photoPath } from "./edge/photos.ts";
import { handleApi, handleMcp, specification } from "./adapters/inbound/tools.ts";
import {
  guidePage,
  keysPage,
  unavailablePage,
  welcomePage,
} from "./adapters/inbound/onboarding.ts";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import {
  watchPage,
  capturePage,
  loginPage,
  catalogPage,
  reportPanel,
  inventoryPage,
} from "./adapters/inbound/catalog.ts";
import { describeInventory, swipePage } from "./adapters/inbound/swipe.ts";
import { errorMessages } from "./adapters/inbound/messages.ts";
import { deckInput, swipeInput } from "./modules/discovery/domain.ts";
import { safeParse } from "valibot";
import { services, sessionSeconds } from "./composition.ts";
import type { Context } from "hono";
import { Hono } from "hono";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", async (c) => {
  c.header("Cache-Control", "no-store");
  try {
    await services(c.env.DB).healthy();
    return c.json({ status: "ok", database: "ok" });
  } catch (error) {
    console.error("D1 health check failed", error);
  }
  return c.json({ status: "unavailable", database: "error" }, 503);
});

function sameOrigin(c: Context) {
  const origin = c.req.header("Origin");
  return !origin || origin === new URL(c.req.url).origin;
}

// Invitation pages carry secrets: never cache, index, frame or leak them via Referer.
// "same-origin" rather than "no-referrer": under no-referrer browsers send `Origin: null`
// on form POSTs, which sameOrigin() rejects with 403.
function protect(c: Context, nonce = "", images = false, bundle = false) {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex");
  const scripts = bundle ? "'self'" : `'${nonce ? "nonce-" + nonce : "none"}'`;
  c.header(
    "Content-Security-Policy",
    `default-src 'none'; ${images ? "img-src 'self' https:; media-src 'self' blob:; connect-src 'self'; font-src 'self';" : ""} style-src ${images ? "'self' " : ""}'unsafe-inline'; script-src ${scripts}; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  );
}

app.get("/", (c) => c.redirect("/guide"));
app.get("/guide", (c) => {
  const nonce = crypto.randomUUID();
  protect(c, nonce);
  return c.html(guidePage(new URL(c.req.url).origin, nonce));
});
// /start only issues keys via the guide's form. A shared or typed link lands on the guide.
app.get("/start", (c) => c.redirect("/guide"));
app.post("/start", async (c) => {
  const nonce = crypto.randomUUID();
  protect(c, nonce);
  if (!sameOrigin(c)) {
    return c.body(null, 403);
  }
  const keys = await services(c.env.DB).onboarding.signUp();
  return c.html(keysPage(new URL(c.req.url).origin, keys, nonce));
});
app.get("/welcome/:code", async (c) => {
  protect(c);
  if (await services(c.env.DB).onboarding.pending(c.req.param("code"))) {
    return c.html(welcomePage());
  }
  return c.html(unavailablePage(), 404);
});
app.post("/welcome/:code", async (c) => {
  const nonce = crypto.randomUUID();
  protect(c, nonce);
  if (!sameOrigin(c)) {
    return c.body(null, 403);
  }
  const keys = await services(c.env.DB).onboarding.redeem(c.req.param("code"));
  if (!keys) {
    return c.html(unavailablePage(), 410);
  }
  return c.html(keysPage(new URL(c.req.url).origin, keys, nonce));
});

app.get("/analysis-video/:token", async (c) => {
  const video = await services(c.env.DB).analysisVideo(c.req.param("token"));
  if (!video) {
    return c.body(null, 404);
  }
  const response = await streamVideo(c.env.PHOTOS, video.id, c.req.header("Range"));
  if (response.ok && c.req.method === "GET") {
    await video.markViewed();
  }
  return response;
});

app.on(["GET", "POST"], "/capture/:token", async (c) => {
  const nonce = crypto.randomUUID();
  protect(c, nonce, true);
  c.header("Referrer-Policy", "strict-origin");
  if (c.req.method === "POST" && !sameOrigin(c)) {
    return c.body(null, 403);
  }
  const upload = await services(c.env.DB).captureUpload(c.req.param("token"));
  if (!upload.ok) {
    if (upload.error === "capture_unavailable") {
      return c.text("このリンクは使えません。チャットでもう一度リンクをもらってください。", 410);
    }
    const error = "撮影済みです。チャットに戻って「撮影したよ」と送ってください。";
    return c.req.method === "POST" ? c.json({ error }, 410) : c.text(error, 410);
  }
  // Hono also routes HEAD here, which link previews use.
  if (c.req.method !== "POST") {
    return c.html(capturePage(nonce));
  }
  // Finish even if the sender disconnects, so a rejected video is always deleted.
  const uploaded = uploadVideo(c.env.PHOTOS, c.req.raw, upload.value.attach);
  c.executionCtx.waitUntil(uploaded);
  return uploaded;
});

const paths = ["/items", "/items/mine", "/items/swipe", "/items/watch/:id"];
// Logging in again on the swipe page keeps the item being offered.
function loginReturn(c: Context) {
  const item = c.req.path === "/items/swipe" ? c.req.query("item") : undefined;
  return item ? `${c.req.path}?${new URLSearchParams({ item })}` : c.req.path;
}
const cookieName = "item_session";
app.use("/items/*", async (c: Context, next) => {
  protect(c, "", true);
  if (c.req.method === "POST" && !sameOrigin(c)) {
    return c.body(null, 403);
  }
  await next();
});

app.on("POST", paths, async (c) => {
  const { key } = await c.req.parseBody();
  const value = typeof key === "string" ? key.trim() : "";
  const prefix = new URL(c.req.url).origin + "/mcp/";
  const secret = value.startsWith(prefix) ? value.slice(prefix.length) : value;
  const token = /^[a-f0-9]{64}$/u.test(secret) ? await services(c.env.DB).login(secret) : null;
  if (!token) {
    return c.html(loginPage(loginReturn(c), true), 401);
  }
  setCookie(c, cookieName, token, {
    path: "/items",
    httpOnly: true,
    // Item links opened from a chat are cross-site; Strict would ask for the key every time.
    sameSite: "Lax",
    secure: c.req.url.startsWith("https:"),
    maxAge: sessionSeconds,
  });
  return c.redirect(loginReturn(c), 303);
});

app.get("/items/report", async (c) => {
  const token = getCookie(c, cookieName);
  const pages = token && (await services(c.env.DB).itemPages(token));
  if (!pages) {
    return c.body(null, 401);
  }
  return c.html(reportPanel(await pages.report()));
});

app.get("/items/videos/:id", async (c) => {
  const token = getCookie(c, cookieName);
  const pages = token && (await services(c.env.DB).itemPages(token));
  const id = c.req.param("id");
  if (!pages || !(await pages.canViewVideo(id))) {
    return c.body(null, 404);
  }
  return streamVideo(c.env.PHOTOS, id, c.req.header("range"));
});

app.get("/items/photos/:id", async (c) => {
  const token = getCookie(c, cookieName);
  const pages = token && (await services(c.env.DB).itemPages(token));
  const key = c.req.param("id");
  if (!pages || !(await pages.canViewPhoto(key, photoPath(key)))) {
    return c.body(null, 404);
  }
  const photo = await c.env.PHOTOS.get(key);
  if (!photo) {
    return c.body(null, 404);
  }
  c.header("Content-Type", photo.httpMetadata?.contentType ?? "application/octet-stream");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  return c.body(photo.body);
});

app.post("/items/logout", async (c) => {
  const token = getCookie(c, cookieName);
  if (token) {
    await services(c.env.DB).logout(token);
  }
  deleteCookie(c, cookieName, { path: "/items" });
  return c.redirect("/items", 303);
});

async function swipePages(c: Context<{ Bindings: Env }>) {
  const token = getCookie(c, cookieName);
  return token ? services(c.env.DB).itemPages(token) : null;
}

app.get("/items/swipe/deck", async (c) => {
  const pages = await swipePages(c);
  if (!pages) {
    return c.body(null, 401);
  }
  const input = safeParse(deckInput, { itemId: c.req.query("item") });
  const deck = input.success ? await pages.deck(input.output) : null;
  return deck?.ok ? c.json(deck.value) : c.json({ error: errorMessages.item_not_found }, 404);
});

app.on("POST", ["/items/swipe/decisions", "/items/swipe/undo"], async (c) => {
  const pages = await swipePages(c);
  if (!pages) {
    return c.body(null, 401);
  }
  const input = safeParse(swipeInput, await c.req.json().catch(() => null));
  if (!input.success) {
    return c.body(null, 400);
  }
  const result = c.req.path.endsWith("/undo")
    ? await pages.undo(input.output)
    : await pages.decide(input.output);
  if (result.ok) {
    return c.json(result.value);
  }
  // 404 is about the user's own item, 409 about the other one.
  return c.json(
    { error: errorMessages[result.error] },
    result.error === "item_not_found" ? 404 : 409,
  );
});

app.post("/items/swipe/reset", async (c) => {
  const pages = await swipePages(c);
  if (!pages) {
    return c.body(null, 401);
  }
  await pages.forgetPasses();
  return c.body(null, 204);
});

app.on("GET", paths, async (c) => {
  const token = getCookie(c, cookieName);
  const pages = token && (await services(c.env.DB).itemPages(token));
  if (!pages) {
    return c.html(loginPage(loginReturn(c)));
  }
  const videoId = c.req.param("id");
  if (videoId) {
    if (!(await pages.canViewVideo(videoId))) {
      return c.text("この動画は閲覧できません。", 404);
    }
    return c.html(watchPage(videoId));
  }
  if (c.req.path === "/items/mine") {
    const nonce = crypto.randomUUID();
    protect(c, nonce, true);
    return c.html(inventoryPage(await pages.mine(), nonce, await pages.report()));
  }
  if (c.req.path === "/items/swipe") {
    protect(c, "", true, true);
    const inventory = describeInventory(await pages.mine(), c.req.query("item"));
    const deck = inventory.offer ? await pages.deck({ itemId: inventory.offer.id }) : null;
    return c.html(swipePage(inventory, deck?.ok ? deck.value : null));
  }
  const query = c.req.query("q")?.trim().slice(0, 200) ?? "";
  const offset = Number(c.req.query("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
    return c.body(null, 400);
  }
  const limit = 12;
  const rows = await pages.browse(query, offset, limit);
  return c.html(catalogPage(rows, query, offset, limit));
});

// Tell MCP clients and agents whether the key is missing or wrong, and where to get one.
function unauthorized(c: Context, missing: boolean) {
  const guide = new URL("/guide", c.req.url).href;
  const message = missing
    ? `鍵が指定されていません。AuthorizationヘッダーにBearerトークンを指定するか、ChatGPT用の接続URLを使ってください。鍵の発行と設定手順: ${guide}`
    : `鍵が無効です。鍵の発行時に表示された値をそのまま設定しているか確認してください。鍵を失った場合は利用者IDを添えて運営に連絡してください。手順: ${guide}`;
  c.header(
    "WWW-Authenticate",
    missing ? 'Bearer realm="swap-item"' : 'Bearer realm="swap-item", error="invalid_token"',
  );
  if (c.req.param("operation")) {
    return c.json({ error: message, guide }, 401);
  }
  return c.json(
    { jsonrpc: "2.0", error: { code: -32_001, message, data: { guide } }, id: null },
    401,
  );
}

app.get("/openapi.json", (c) => c.json(specification(new URL(c.req.url).origin)));
app.on(["GET", "DELETE"], "/mcp/:invite?", (c) => {
  c.header("Allow", "POST");
  c.header("Cache-Control", "no-store");
  return c.body(null, 405);
});
app.on("POST", ["/mcp/:invite?", "/api/:operation"], async (c) => {
  c.header("Cache-Control", "no-store");
  if (!sameOrigin(c)) {
    return c.body(null, 403);
  }
  const key =
    c.req.header("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/iu)?.[1] ?? c.req.param("invite");
  const valid = key !== undefined && /^[a-f0-9]{64}$/u.test(key);
  const authenticated = valid ? await services(c.env.DB, c.env.PHOTOS).authenticate(key) : null;
  if (!authenticated) {
    return unauthorized(c, !c.req.header("Authorization") && !c.req.param("invite"));
  }
  const actions = { ...authenticated, origin: new URL(c.req.url).origin };
  const operation = c.req.param("operation");
  // Headers set on `c` are not added to a Response built elsewhere.
  const response = await (operation
    ? handleApi(operation, c.req.raw, actions)
    : handleMcp(c.req.raw, actions));
  response.headers.set("Cache-Control", "no-store");
  return response;
});

export default Object.assign(app, {
  async scheduled(_event: ScheduledController, env: Env) {
    await services(env.DB, env.PHOTOS).findExchanges();
  },
});
