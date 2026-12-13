import { handleApi, handleMcp, specification } from "./adapters/inbound/tools.ts";
import {
  guidePage,
  keysPage,
  unavailablePage,
  welcomePage,
} from "./adapters/inbound/onboarding.ts";
import { services } from "./composition.ts";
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
function protect(c: Context, nonce = "") {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex");
  c.header(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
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
