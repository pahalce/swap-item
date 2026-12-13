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

export default app;
