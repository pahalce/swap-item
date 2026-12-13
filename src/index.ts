import { handleApi, handleMcp, specification } from "./adapters/inbound/tools.ts";
import { services } from "./composition.ts";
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

app.get("/openapi.json", (c) => c.json(specification(new URL(c.req.url).origin)));
app.on(["GET", "DELETE"], "/mcp/:invite?", (c) => {
  c.header("Allow", "POST");
  c.header("Cache-Control", "no-store");
  return c.body(null, 405);
});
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
