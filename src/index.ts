import { streamVideo, uploadVideo, videoPath } from "./edge/video.ts";
import { appShell } from "./edge/shell.ts";
import { photoStore, photoPath } from "./edge/photos.ts";
import { handleApi, handleMcp, specification } from "./adapters/inbound/tools.ts";
import {
  guidePage,
  keysPage,
  unavailablePage,
  welcomePage,
} from "./adapters/inbound/onboarding.ts";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { loginInput, toCatalogPage, webPaths } from "./adapters/inbound/web.ts";
import type {
  CaptureState,
  Inventory,
  ReportState,
  SessionState,
  WatchState,
} from "./adapters/inbound/web.ts";
import { safeParse } from "valibot";
import { services, sessionSeconds } from "./composition.ts";
import type { Context } from "hono";
import { Hono } from "hono";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", async (c) => {
  c.header("Cache-Control", "no-store");
  try {
    if (await services(c.env.DB).healthy()) {
      return c.json({ status: "ok", database: "ok" });
    }
  } catch (error) {
    console.error("D1 health check failed", error);
  }
  return c.json({ status: "unavailable", database: "error" }, 503);
});

function captureStateOf(
  upload: { ok: true } | { ok: false; error: "capture_unavailable" | "video_already_uploaded" },
): CaptureState {
  if (upload.ok) {
    return { state: "ready" };
  }
  return { state: upload.error === "capture_unavailable" ? "unavailable" : "uploaded" };
}

function sameOrigin(c: Context) {
  const origin = c.req.header("Origin");
  return !origin || origin === new URL(c.req.url).origin;
}

// Invitation pages carry secrets: never cache, index, frame or leak them via Referer.
// "same-origin" rather than "no-referrer": under no-referrer browsers send `Origin: null`
// on form POSTs, which sameOrigin() rejects with 403.
function protect(c: Context, nonce = "") {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex");
  c.header(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'unsafe-inline'; script-src '${nonce ? "nonce-" + nonce : "none"}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  );
}

// The single-page app (web/) renders these paths. Its scripts and styles come from this
// origin's static assets; the nonce covers the styles its UI components add at runtime
// and the scripts Vite injects during development.
async function shell(c: Context<{ Bindings: Env }>) {
  const nonce = crypto.randomUUID();
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex");
  c.header("X-Content-Type-Options", "nosniff");
  c.header(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'nonce-${nonce}'; img-src 'self' https: data:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  );
  const page = await appShell(c.env.ASSETS, new URL(c.req.url).origin, nonce);
  return page === null ? c.body(null, 503) : c.html(page);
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

// The capture link is the credential, so the page and its API need no session.
app.use("/capture/*", async (c: Context, next) => {
  if (c.req.method === "POST" && !sameOrigin(c)) {
    return c.body(null, 403);
  }
  c.header("Cache-Control", "no-store");
  await next();
  // The token is in the path: send only the origin to the static assets.
  c.header("Referrer-Policy", "strict-origin");
});
app.get("/capture/:token", shell);
app.get("/capture/:token/state", async (c) => {
  const upload = await services(c.env.DB).captureUpload(c.req.param("token"));
  return c.json(captureStateOf(upload));
});
app.post("/capture/:token", async (c) => {
  const upload = await services(c.env.DB).captureUpload(c.req.param("token"));
  if (!upload.ok) {
    return c.json(captureStateOf(upload), 410);
  }
  return uploadVideo(c.env.PHOTOS, c.req.raw, upload.value.attach);
});

const cookieName = "item_session";
app.use("/items/*", async (c: Context, next) => {
  if (c.req.method === "POST" && !sameOrigin(c)) {
    return c.body(null, 403);
  }
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex");
  await next();
});
app.on("GET", ["/items", "/items/mine", "/items/watch/:id"], shell);

async function pages(c: Context<{ Bindings: Env }>) {
  const token = getCookie(c, cookieName);
  return token ? services(c.env.DB).itemPages(token) : null;
}

// Always 200, so the app can tell "signed out" from a failed request.
app.get(webPaths.session, async (c) =>
  c.json({ signedIn: (await pages(c)) !== null } satisfies SessionState),
);

app.post(webPaths.login, async (c) => {
  const input = safeParse(loginInput, await c.req.json().catch(() => null));
  const value = input.success ? input.output.key.trim() : "";
  const prefix = new URL(c.req.url).origin + "/mcp/";
  const secret = value.startsWith(prefix) ? value.slice(prefix.length) : value;
  const token = /^[a-f0-9]{64}$/u.test(secret) ? await services(c.env.DB).login(secret) : null;
  if (!token) {
    return c.body(null, 401);
  }
  setCookie(c, cookieName, token, {
    path: "/items",
    httpOnly: true,
    sameSite: "Strict",
    secure: c.req.url.startsWith("https:"),
    maxAge: sessionSeconds,
  });
  return c.body(null, 204);
});

app.post(webPaths.logout, async (c) => {
  const token = getCookie(c, cookieName);
  if (token) {
    await services(c.env.DB).logout(token);
  }
  deleteCookie(c, cookieName, { path: "/items" });
  return c.body(null, 204);
});

app.get(webPaths.catalog, async (c) => {
  const session = await pages(c);
  if (!session) {
    return c.body(null, 401);
  }
  const query = c.req.query("q")?.trim().slice(0, 200) ?? "";
  const offset = Number(c.req.query("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
    return c.body(null, 400);
  }
  const limit = 12;
  return c.json(toCatalogPage(await session.browse(query, offset, limit), offset, limit));
});

app.get(webPaths.inventory, async (c) => {
  const session = await pages(c);
  if (!session) {
    return c.body(null, 401);
  }
  return c.json({ items: await session.mine() } satisfies Inventory);
});

app.get(webPaths.report, async (c) => {
  const session = await pages(c);
  if (!session) {
    return c.body(null, 401);
  }
  return c.json({ report: await session.report() } satisfies ReportState);
});

app.get("/items/api/watch/:id", async (c) => {
  const session = await pages(c);
  if (!session) {
    return c.body(null, 401);
  }
  const id = c.req.param("id");
  if (!(await session.canViewVideo(id))) {
    return c.body(null, 404);
  }
  return c.json({ video: videoPath(id) } satisfies WatchState);
});

app.get("/items/videos/:id", async (c) => {
  const session = await pages(c);
  const id = c.req.param("id");
  if (!session || !(await session.canViewVideo(id))) {
    return c.body(null, 404);
  }
  return streamVideo(c.env.PHOTOS, id, c.req.header("range"));
});

app.get("/items/photos/:id", async (c) => {
  const session = await pages(c);
  const key = c.req.param("id");
  if (!session || !(await session.canViewPhoto(key, photoPath(key)))) {
    return c.body(null, 404);
  }
  const photo = await photoStore(c.env.PHOTOS).get(key);
  if (!photo) {
    return c.body(null, 404);
  }
  c.header("Content-Type", photo.httpMetadata?.contentType ?? "application/octet-stream");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  return c.body(photo.body);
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
  return operation ? handleApi(operation, c.req.raw, actions) : handleMcp(c.req.raw, actions);
});

export default Object.assign(app, {
  async scheduled(_event: ScheduledController, env: Env) {
    await services(env.DB, env.PHOTOS).findExchanges();
  },
});
