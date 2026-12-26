import { Hono } from "hono";
import type { Context } from "hono";
import { safeParse } from "valibot";
import { accountPage, loginPage } from "../adapters/inbound/account.ts";
import type { LoginNotice } from "../adapters/inbound/account.ts";
import { services } from "../composition.ts";
import { returnPath } from "../modules/account/domain.ts";
import { callbackPath, googleClient, googleIdentity, googleLoginUrl } from "./google.ts";
import { protect, sameOrigin } from "./guard.ts";
import { connectedApps, oauthOf } from "./oauth.ts";
import { endSession, keepLogin, keepSession, takeLogin, googleViewer, viewer } from "./session.ts";

export const auth = new Hono<{ Bindings: Env }>();

const home = "/items";
const returnOf = (c: Context) => {
  const path = safeParse(returnPath, c.req.query("return"));
  return path.success ? path.output : null;
};
const accountOf = (c: Context<{ Bindings: Env }>) => services(c.env.DB).account;

function askToLogIn(
  c: Context<{ Bindings: Env }>,
  returnTo: string,
  notice?: LoginNotice,
  status: 200 | 400 | 502 = 200,
) {
  protect(c, "", true);
  const google = googleClient(c.env) !== null;
  return c.html(loginPage(returnTo, { google, notice }), status);
}

auth.get("/login", (c) => askToLogIn(c, returnOf(c) ?? home));

auth.get("/login/google", async (c) => {
  protect(c);
  const client = googleClient(c.env);
  if (!client) {
    return c.body(null, 404);
  }
  const { origin } = new URL(c.req.url);
  const returnTo = safeParse(returnPath, returnOf(c) ?? home);
  if (!returnTo.success) {
    return c.body(null, 400);
  }
  const login = await accountOf(c).beginLogin(returnTo.output);
  keepLogin(c, login.state);
  return c.redirect(await googleLoginUrl(client, origin, login), 303);
});

auth.get(callbackPath, async (c) => {
  const client = googleClient(c.env);
  const state = takeLogin(c);
  const login = client && state ? await accountOf(c).finishLogin(state) : null;
  if (!client || !state || !login) {
    return askToLogIn(c, home, "expired", 400);
  }
  if (c.req.query("error") === "access_denied") {
    return askToLogIn(c, login.returnTo, "cancelled");
  }
  try {
    const identity = await googleIdentity(client, new URL(c.req.url), { ...login, state });
    keepSession(c, await accountOf(c).signIn(identity));
  } catch (error) {
    // Never log the callback URL: it carries the authorization code.
    console.error("Google sign-in failed", error);
    return askToLogIn(c, login.returnTo, "failed", 502);
  }
  protect(c);
  return c.redirect(login.returnTo, 303);
});

auth.get("/account", async (c) => {
  const owner = await viewer(c);
  if (!owner) {
    return askToLogIn(c, "/account");
  }
  protect(c, "", true);
  const [email, connections, unanswered] = await Promise.all([
    accountOf(c).email(owner),
    googleClient(c.env) ? connectedApps(c, owner) : [],
    services(c.env.DB).itemPages(owner).proposals.unanswered(),
  ]);
  return c.html(accountPage(email, connections, unanswered));
});

auth.post("/account/disconnect", async (c) => {
  protect(c);
  const owner = await googleViewer(c);
  if (!sameOrigin(c) || !owner) {
    return c.body(null, 403);
  }
  const { connection } = await c.req.parseBody();
  if (typeof connection === "string") {
    await oauthOf(c).revokeGrant(connection, owner);
  }
  return c.redirect("/account", 303);
});

auth.post("/logout", async (c) => {
  protect(c);
  if (!sameOrigin(c)) {
    return c.body(null, 403);
  }
  await endSession(c);
  return c.redirect("/login", 303);
});
