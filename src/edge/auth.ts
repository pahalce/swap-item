import { Hono } from "hono";
import type { Context } from "hono";
import { safeParse } from "valibot";
import { accountPage, loginPage } from "../adapters/inbound/account.ts";
import type { LoginNotice } from "../adapters/inbound/account.ts";
import { services } from "../composition.ts";
import { returnPath } from "../modules/account/domain.ts";
import { callbackPath, googleClient, verifiedGoogleIdentity, googleLoginUrl } from "./google.ts";
import { protect, sameOrigin } from "./guard.ts";
import { connectedApps, oauthOf } from "./oauth.ts";
import { endSession, keepLogin, keepSession, takeLogin, viewer } from "./session.ts";

export const auth = new Hono<{ Bindings: Env }>();

const home = "/items";
const returnOf = (c: Context) => {
  const path = safeParse(returnPath, c.req.query("return"));
  return path.success ? path.output : null;
};
const accountOf = (c: Context<{ Bindings: Env }>) => services(c.env.DB, c.env.PHOTOS).account;

function askToLogIn(
  c: Context<{ Bindings: Env }>,
  returnTo: string,
  notice?: LoginNotice,
  status: 200 | 400 | 502 = 200,
) {
  protect(c, "", true);
  return c.html(loginPage(returnTo, { notice }), status);
}

auth.get("/login", (c) => askToLogIn(c, returnOf(c) ?? home));

auth.get("/login/google", async (c) => {
  protect(c);
  const { origin } = new URL(c.req.url);
  const returnTo = safeParse(returnPath, returnOf(c) ?? home);
  if (!returnTo.success) {
    return c.body(null, 400);
  }
  const login = await accountOf(c).beginLogin(returnTo.output);
  keepLogin(c, login.state);
  return c.redirect(await googleLoginUrl(googleClient(c.env), origin, login), 303);
});

auth.get(callbackPath, async (c) => {
  const state = takeLogin(c);
  const login = state ? await accountOf(c).finishLogin(state) : null;
  if (!state || !login) {
    return askToLogIn(c, home, "expired", 400);
  }
  if (c.req.query("error") === "access_denied") {
    return askToLogIn(c, login.returnTo, "cancelled");
  }
  try {
    const identity = await verifiedGoogleIdentity(googleClient(c.env), new URL(c.req.url), {
      ...login,
      state,
    });
    keepSession(c, await accountOf(c).signIn(identity));
  } catch (error) {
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
    connectedApps(c, owner),
    services(c.env.DB, c.env.PHOTOS).itemPages(owner).proposals.unanswered(),
  ]);
  return c.html(accountPage(email, connections, unanswered));
});

auth.post("/account/disconnect", async (c) => {
  protect(c);
  const owner = await viewer(c);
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
  c.header("Clear-Site-Data", '"cache"');
  return c.redirect("/login", 303);
});
