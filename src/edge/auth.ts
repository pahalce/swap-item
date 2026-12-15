import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import { generateRandomCodeVerifier, generateRandomNonce, generateRandomState } from "oauth4webapi";
import { Hono } from "hono";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { html } from "hono/html";
import { parse, object, string, array } from "valibot";
import { hash as fingerprint, identities } from "../composition.ts";
import { googleLogin, googleSubject } from "./google.ts";
import { protocol, endpoint, scope } from "./mcp-oauth.ts";
import type { AuthBindings } from "./mcp-oauth.ts";

type Bindings = AuthBindings;
type App = { Bindings: Bindings; Variables: { workerContext: ExecutionContext } };
const flowCookie = "__Host-swap-login";
const auth = new Hono<App>();

auth.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.header(
    "Referrer-Policy",
    c.req.path === "/items/auth" || c.req.path === "/oauth/authorize"
      ? "same-origin"
      : "no-referrer",
  );
  c.header(
    "Content-Security-Policy",
    "default-src 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'",
  );
  if (
    new URL(c.req.url).origin !== c.env.AUTH_ORIGIN ||
    !c.env.AUTH_ORIGIN.startsWith("https://")
  ) {
    return c.body(null, 404);
  }
  const origin = c.req.header("Origin");
  if (
    origin &&
    origin !== c.env.AUTH_ORIGIN &&
    (c.req.path === endpoint || c.req.path.startsWith("/items/"))
  ) {
    return c.body(null, 403);
  }
  if (c.req.method === "POST" && c.req.path.startsWith("/items/") && origin !== c.env.AUTH_ORIGIN) {
    return c.body(null, 403);
  }
  await next();
});
auth.onError((_error, c) => c.text("認証を完了できませんでした。接続をやり直してください。", 400));

async function begin(c: Context<App>, authorization?: AuthRequest, link?: string) {
  const browser = generateRandomState();
  const flow = {
    state: generateRandomState(),
    nonce: generateRandomNonce(),
    verifier: generateRandomCodeVerifier(),
    link_session: link ? await fingerprint(link) : null,
  };
  await identities(c.env.DB).begin(browser, flow, authorization);
  setCookie(c, flowCookie, browser, {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "Lax",
    maxAge: 300,
  });
  return c.redirect(await googleLogin(c.env, flow), 303);
}
auth.get("/items/auth", async (c) => {
  const session = getCookie(c, "item_session");
  const store = identities(c.env.DB);
  const owner = session && (await store.sessionOwner(session));
  const connections = owner ? await store.clients(owner) : [];
  return c.html(
    html`<html lang="ja">
      <meta charset="utf-8" />
      <title>アカウント接続</title>
      <h1>アカウント接続</h1>
      <p>
        既存の出品を引き継ぐには、先に<a href="/items">従来の鍵でログイン</a>してから Google
        アカウントを連携してください。初回の Google ログインでは新しい利用者 ID が作成されます。
      </p>
      <form method="post" action="/items/auth/login">
        <button>
          ${session && !session.startsWith("g.") ? "この利用者に Google アカウントを連携" : "Google でログイン"}
        </button>
      </form>
      <a href="/items/mine">自分の商品</a
      >${connections.map((row) => html`<form method="post" action="/items/auth/disconnect"><button name="client" value="${row.client}">${row.client} の接続を解除</button></form>`)}
    </html>`,
  );
});
auth.post("/items/auth/login", (c) => {
  const session = getCookie(c, "item_session");
  return begin(c, undefined, session?.startsWith("g.") ? undefined : session);
});
auth.get("/oauth/authorize", async (c) => {
  const { server, resource, allowed } = protocol(c.env);
  const api = server.getOAuthApi(c.env);
  const request = await api.parseAuthRequest(c.req.raw);
  if (
    !request.state ||
    request.codeChallengeMethod !== "S256" ||
    !request.codeChallenge ||
    c.req.queries("resource")?.length !== 1 ||
    c.req.query("resource") !== resource ||
    !allowed.includes(request.redirectUri) ||
    request.scope.length !== 1 ||
    request.scope[0] !== scope
  ) {
    return c.body(null, 400);
  }
  const consent = await api.beginConsent(request);
  const page = html`<html lang="ja">
    <meta charset="utf-8" />
    <title>接続の許可</title>
    <h1>自分の商品一覧の読み取りを許可しますか？</h1>
    <p>クライアント ${request.clientId}</p>
    <p>戻り先 ${request.redirectUri}</p>
    <p>
      次に選ぶ Google アカウントで接続します。既存の鍵を使う方は、先に<a href="/items/auth"
        >アカウント連携</a
      >を済ませてください。
    </p>
    <form method="post" action="/items/auth/consent">
      <input type="hidden" name="handle" value="${consent.handle}" /><button
        name="decision"
        value="approve"
      >
        許可して Google に進む</button
      ><button name="decision" value="deny">拒否</button>
    </form>
  </html>`;
  return new Response(await page, {
    headers: new Headers([...consent.headers, ["Content-Type", "text/html; charset=utf-8"]]),
  });
});
auth.post("/items/auth/consent", async (c) => {
  const api = protocol(c.env).server.getOAuthApi(c.env);
  const form = await c.req.parseBody();
  if (typeof form.handle !== "string") {
    return c.body(null, 400);
  }
  if (form.decision === "deny") {
    const denied = await api.denyConsent(c.req.raw, form.handle);
    return new Response(null, { status: 303, headers: denied.headers });
  }
  if (form.decision !== "approve") {
    return c.body(null, 400);
  }
  const consent = await api.approveConsent(c.req.raw, form.handle, { scope: [scope] });
  for (const value of consent.headers.getSetCookie()) {
    c.header("Set-Cookie", value, { append: true });
  }
  return begin(c, consent.request);
});
auth.get("/items/auth/callback", async (c) => {
  const browser = getCookie(c, flowCookie);
  const state = c.req.query("state");
  if (!browser || !state) {
    return c.body(null, 400);
  }
  const store = identities(c.env.DB);
  const flow = await store.consume(browser, state);
  if (!flow) {
    return c.body(null, 400);
  }
  const subject = await googleSubject(c.env, new URL(c.req.url), flow);
  if (!subject) {
    return c.body(null, 401);
  }
  const owner = await store.resolve(subject, flow.link_session);
  if (!owner) {
    return c.text("連携を確認できません。現在のアカウントでログインし直してください。", 409);
  }
  setCookie(c, "item_session", await store.session(owner), {
    path: "/items",
    secure: true,
    httpOnly: true,
    // The first inventory GET follows a cross-site Google callback.
    sameSite: "Lax",
    maxAge: 1800,
  });
  if (!flow.authorization) {
    return c.redirect("/items/mine", 303);
  }
  const request = parse(
    object({
      responseType: string(),
      clientId: string(),
      redirectUri: string(),
      scope: array(string()),
      state: string(),
      codeChallenge: string(),
      codeChallengeMethod: string(),
      resource: string(),
      issuer: string(),
    }),
    JSON.parse(flow.authorization),
  );
  const generation = crypto.randomUUID();
  const grant = await protocol(c.env)
    .server.getOAuthApi(c.env)
    .completeAuthorization({
      request,
      userId: owner,
      scope: [scope],
      metadata: {},
      props: { generation },
    });
  await store.connect(owner, request.clientId, generation);
  return c.redirect(grant.redirectTo, 303);
});
auth.post("/items/auth/disconnect", async (c) => {
  const session = getCookie(c, "item_session");
  const { client } = await c.req.parseBody();
  if (!session || typeof client !== "string") {
    return c.body(null, 400);
  }
  await identities(c.env.DB).disconnect(session, client);
  return c.redirect("/items/auth", 303);
});
auth.all("*", (c) => {
  const { server, protectedServer } = protocol(
    c.env,
    c.req.path === "/oauth/token" && c.req.method === "POST" ? c.req.raw.clone() : undefined,
  );
  const resource =
    c.req.path === endpoint || c.req.path.startsWith("/.well-known/oauth-protected-resource");
  return (resource ? protectedServer : server).fetch(c.req.raw, c.env, c.get("workerContext"));
});
export function authFetch(request: Request, env: Bindings, ctx: ExecutionContext) {
  const router = new Hono<App>();
  router.use("*", async (c, next) => {
    c.set("workerContext", ctx);
    await next();
  });
  router.route("/", auth);
  return router.fetch(request, env, ctx);
}
