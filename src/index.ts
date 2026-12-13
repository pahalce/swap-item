import { photoStore, photoPath } from "./edge/photos.ts";
import { bodyLimit } from "hono/body-limit";
import { maxPhotoBytes, parseUpload } from "./adapters/inbound/upload.ts";
import { handleApi, handleMcp, specification } from "./adapters/inbound/tools.ts";
import {
  guidePage,
  keysPage,
  unavailablePage,
  welcomePage,
} from "./adapters/inbound/onboarding.ts";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { loginPage, catalogPage, inventoryPage } from "./adapters/inbound/catalog.ts";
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

function sameOrigin(c: Context) {
  const origin = c.req.header("Origin");
  return !origin || origin === new URL(c.req.url).origin;
}

// Invitation pages carry secrets: never cache, index, frame or leak them via Referer.
// "same-origin" rather than "no-referrer": under no-referrer browsers send `Origin: null`
// on form POSTs, which sameOrigin() rejects with 403.
function protect(c: Context, nonce = "", images = false) {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex");
  c.header(
    "Content-Security-Policy",
    `default-src 'none'; ${images ? "img-src 'self' https:;" : ""} style-src 'unsafe-inline'; script-src '${nonce ? "nonce-" + nonce : "none"}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  );
}

app.get("/", (c) => c.redirect("/guide"));
app.get("/guide", (c) => {
  const nonce = crypto.randomUUID();
  protect(c, nonce);
  return c.html(guidePage(new URL(c.req.url).origin, nonce));
});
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

const paths = ["/items", "/items/mine"];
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
    return c.html(loginPage(c.req.path, true), 401);
  }
  setCookie(c, cookieName, token, {
    path: "/items",
    httpOnly: true,
    sameSite: "Strict",
    secure: c.req.url.startsWith("https:"),
    maxAge: sessionSeconds,
  });
  return c.redirect(c.req.path, 303);
});

app.post(
  "/items/upload",
  bodyLimit({
    maxSize: maxPhotoBytes + 16_384,
    onError: (c) => c.text("写真は1 MB以下にしてください。", 413),
  }),
  async (c) => {
    const token = getCookie(c, cookieName);
    const pages = token && (await services(c.env.DB).itemPages(token));
    if (!pages) {
      return c.html(loginPage("/items/mine"), 401);
    }
    const form = await c.req.raw.formData().catch(() => null);
    if (!form) {
      return c.text("フォームを確認してください。", 400);
    }
    const parsed = await parseUpload(form);
    const result = parsed.value
      ? await photoStore(c.env.PHOTOS).register(parsed.value, pages.register)
      : parsed;
    if ("error" in result && result.error) {
      const nonce = crypto.randomUUID();
      protect(c, nonce, true);
      return c.html(inventoryPage(await pages.mine(), nonce, result.error), 400);
    }
    return c.redirect("/items/mine", 303);
  },
);

app.get("/items/photos/:id", async (c) => {
  const token = getCookie(c, cookieName);
  const pages = token && (await services(c.env.DB).itemPages(token));
  const key = c.req.param("id");
  if (!pages || !(await pages.canViewPhoto(key, photoPath(key)))) {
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

app.post("/items/logout", async (c) => {
  const token = getCookie(c, cookieName);
  if (token) {
    await services(c.env.DB).logout(token);
  }
  deleteCookie(c, cookieName, { path: "/items" });
  return c.redirect("/items", 303);
});

app.on("GET", paths, async (c) => {
  const token = getCookie(c, cookieName);
  const pages = token && (await services(c.env.DB).itemPages(token));
  if (!pages) {
    return c.html(loginPage(c.req.path));
  }
  if (c.req.path === "/items/mine") {
    const nonce = crypto.randomUUID();
    protect(c, nonce, true);
    return c.html(inventoryPage(await pages.mine(), nonce));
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
  if (!key || !/^[a-f0-9]{64}$/u.test(key)) {
    return c.body(null, 401);
  }
  const actions = await services(c.env.DB).authenticate(key);
  if (!actions) {
    return c.body(null, 401);
  }
  const operation = c.req.param("operation");
  return operation ? handleApi(operation, c.req.raw, actions) : handleMcp(c.req.raw, actions);
});

export default Object.assign(app, {
  async scheduled(_event: ScheduledController, env: Env) {
    await services(env.DB).findExchanges();
  },
});
