import { handleApi, handleMcp, specification } from "./mcp.ts";
import { findExchanges } from "./matching.ts";
import { drizzle } from "drizzle-orm/d1";
import { sql } from "drizzle-orm";
import { Hono } from "hono";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", async (c) => {
  c.header("Cache-Control", "no-store");
  try {
    const result = await drizzle(c.env.DB).get<{ ok: number }>(sql`SELECT 1 AS ok`);
    if (result?.ok === 1) {
      return c.json({ status: "ok", database: "ok" });
    }
  } catch (error) {
    console.error("D1 health check failed", error);
  }
  return c.json({ status: "unavailable", database: "error" }, 503);
});

app.get("/openapi.json", (c) => c.json(specification(new URL(c.req.url).origin)));
app.on("POST", ["/mcp/:invite?", "/api/:operation"], async (c) => {
  c.header("Cache-Control", "no-store");
  const origin = c.req.header("Origin");
  if (origin && origin !== new URL(c.req.url).origin) {
    return c.body(null, 403);
  }
  const key =
    c.req.header("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/iu)?.[1] ?? c.req.param("invite");
  if (!key || !/^[a-f0-9]{64}$/u.test(key)) {
    return c.body(null, 401);
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const owner = await c.env.DB.prepare("SELECT owner FROM invitations WHERE digest=?")
    .bind(new Uint8Array(digest).toHex())
    .first<string>("owner");
  if (!owner) {
    return c.body(null, 401);
  }
  const identity = { db: c.env.DB, owner };
  const operation = c.req.param("operation");
  return operation ? handleApi(operation, c.req.raw, identity) : handleMcp(c.req.raw, identity);
});

export default Object.assign(app, {
  async scheduled(_event: ScheduledController, env: Env) {
    await findExchanges(env.DB);
  },
});
