import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { services, sessionSeconds } from "../composition.ts";
import { loginLifetimeMs, sessionLifetimeMs } from "../modules/account/domain.ts";

// Local development runs on http, where browsers refuse the __Host- prefix.
const secure = (c: Context) => c.req.url.startsWith("https:");
const nameOf = (c: Context, name: string) => (secure(c) ? "__Host-" : "") + name;
// Lax: links from a chat and the way back from Google are cross-site.
const options = (c: Context) =>
  ({ path: "/", secure: secure(c), httpOnly: true, sameSite: "Lax" }) as const;

function readSession(c: Context) {
  return getCookie(c, nameOf(c, "session"));
}
export function keepSession(c: Context, session: string) {
  setCookie(c, nameOf(c, "session"), session, {
    ...options(c),
    maxAge: sessionLifetimeMs / 1000,
  });
}
// The session of someone who logged in with a key.
const keySession = "item_session";
export function keepKeySession(c: Context, session: string) {
  setCookie(c, keySession, session, { ...options(c), maxAge: sessionSeconds });
}

export async function googleViewer(c: Context<{ Bindings: Env }>) {
  const session = readSession(c);
  return session ? services(c.env.DB).account.sessionOwner(session) : null;
}
export async function viewer(c: Context<{ Bindings: Env }>) {
  const key = getCookie(c, keySession);
  return (await googleViewer(c)) ?? (key ? services(c.env.DB).keySessionOwner(key) : null);
}

export async function endSession(c: Context<{ Bindings: Env }>) {
  const actions = services(c.env.DB);
  const session = readSession(c);
  const key = getCookie(c, keySession);
  await Promise.all([session && actions.account.signOut(session), key && actions.logout(key)]);
  deleteCookie(c, nameOf(c, "session"), options(c));
  deleteCookie(c, keySession, options(c));
}

// The answer from Google must come back to the browser that asked. One cookie per
// attempt, so signing in from two tabs works.
const attempt = (c: Context, state: string) => nameOf(c, "login-" + state.slice(0, 16));

export function keepLogin(c: Context, state: string) {
  setCookie(c, attempt(c, state), state, { ...options(c), maxAge: loginLifetimeMs / 1000 });
}
export function takeLogin(c: Context) {
  const state = c.req.query("state");
  if (!state || !/^[a-f0-9]{64}$/u.test(state)) {
    return null;
  }
  const name = attempt(c, state);
  const held = getCookie(c, name) === state;
  deleteCookie(c, name, options(c));
  return held ? state : null;
}
