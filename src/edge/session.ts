import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { services } from "../composition.ts";
import { loginLifetimeMs, sessionLifetimeMs } from "../modules/account/domain.ts";

const secure = (c: Context) => c.req.url.startsWith("https:");
const nameOf = (c: Context, name: string) => (secure(c) ? "__Host-" : "") + name;
const sentOnLinksFromOtherSites = "Lax";
const options = (c: Context) =>
  ({ path: "/", secure: secure(c), httpOnly: true, sameSite: sentOnLinksFromOtherSites }) as const;

function readSession(c: Context) {
  return getCookie(c, nameOf(c, "session"));
}
export function keepSession(c: Context, session: string) {
  setCookie(c, nameOf(c, "session"), session, {
    ...options(c),
    maxAge: sessionLifetimeMs / 1000,
  });
}

export async function viewer(c: Context<{ Bindings: Env }>) {
  const session = readSession(c);
  return session ? services(c.env.DB, c.env.PHOTOS).account.sessionOwner(session) : null;
}

export async function endSession(c: Context<{ Bindings: Env }>) {
  const session = readSession(c);
  if (session) {
    await services(c.env.DB, c.env.PHOTOS).account.signOut(session);
  }
  deleteCookie(c, nameOf(c, "session"), options(c));
}

const loginAttemptCookie = (c: Context, state: string) => nameOf(c, "login-" + state.slice(0, 16));

export function keepLogin(c: Context, state: string) {
  setCookie(c, loginAttemptCookie(c, state), state, {
    ...options(c),
    maxAge: loginLifetimeMs / 1000,
  });
}
export function takeLogin(c: Context) {
  const state = c.req.query("state");
  if (!state || !/^[a-f0-9]{64}$/u.test(state)) {
    return null;
  }
  const name = loginAttemptCookie(c, state);
  const held = getCookie(c, name) === state;
  deleteCookie(c, name, options(c));
  return held ? state : null;
}
