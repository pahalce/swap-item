import { AuthorizationError, OAuthAuthorizationServer } from "@cloudflare/workers-oauth-provider";
import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import { Hono } from "hono";
import type { Context } from "hono";
import { array, object, parse, safeParse, string } from "valibot";
import { consentPage, consentUnavailablePage, loginPage } from "../adapters/inbound/account.ts";
import { services } from "../composition.ts";
import { ownerId } from "../modules/shared/domain.ts";
import type { OwnerId } from "../modules/shared/domain.ts";
import { appAt, canRegister } from "./apps.ts";
import { protect, sameOrigin } from "./guard.ts";
import { viewer } from "./session.ts";
import { workerContext } from "./worker-context.ts";

type App = { Bindings: Env };

const scopeForAllTools = "swap";
const authorizePath = "/oauth/authorize";
const dayInSeconds = 24 * 60 * 60;
const idleConnectionLifetime = 90 * dayInSeconds;
const registrationLifetimeRenewedAtHalf = 2 * idleConnectionLifetime;

const resourceOf = (origin: string) => origin + "/mcp";
const metadataPath = "/.well-known/oauth-protected-resource";

const registration = object({ redirect_uris: array(string()) });

function authorizationServer(origin: string) {
  return new OAuthAuthorizationServer({
    issuer: origin,
    authorizeEndpoint: authorizePath,
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    resources: [resourceOf(origin)],
    defaultResource: resourceOf(origin),
    scopesSupported: [scopeForAllTools],
    clientIdMetadataDocumentEnabled: false,
    accessTokenTTL: 60 * 60,
    refreshTokenTTL: idleConnectionLifetime,
    refreshTokenIdleTTL: idleConnectionLifetime,
    clientRegistrationTTL: registrationLifetimeRenewedAtHalf,
    clientRegistrationCallback({ clientMetadata }) {
      const asked = safeParse(registration, clientMetadata);
      if (asked.success && asked.output.redirect_uris.every(canRegister)) {
        return undefined;
      }
      console.warn("Rejected OAuth client registration", clientMetadata.redirect_uris);
      return {
        code: "invalid_redirect_uri",
        description:
          "Only ChatGPT, Claude, Grok, Muse, and AI apps running on the user's own computer can connect to swap-item.",
      };
    },
    onError({ code, status, internal }) {
      console.warn("OAuth error", { code, status, reason: internal.reason });
    },
  });
}

function withRecords(c: Context<App>) {
  return { ...c.env, OAUTH_KV: services(c.env.DB, c.env.PHOTOS).oauthRecords };
}
export function oauthOf(c: Context<App>) {
  return authorizationServer(new URL(c.req.url).origin).getOAuthApi(withRecords(c));
}

const connection = object({ app: string() });
export async function connectedApps(c: Context<App>, owner: OwnerId) {
  const { items } = await oauthOf(c).listUserGrants(owner);
  return items
    .map(({ id, createdAt, metadata }) => ({
      id,
      name: parse(connection, metadata).app,
      since: new Date(createdAt * 1000),
    }))
    .sort((a, b) => b.since.getTime() - a.since.getTime());
}

export async function tokenOwner(c: Context<App>, token: string): Promise<OwnerId | null> {
  const { origin } = new URL(c.req.url);
  const valid = await authorizationServer(origin).validateToken(
    resourceOf(origin),
    token,
    withRecords(c),
  );
  return valid ? parse(ownerId, valid.userId) : null;
}

export function challenge(c: Context<App>) {
  return `resource_metadata="${new URL(c.req.url).origin}${metadataPath}/mcp"`;
}

export const oauth = new Hono<App>();

oauth.on("GET", [metadataPath, metadataPath + "/mcp"], (c) => {
  const { origin } = new URL(c.req.url);
  c.header("Access-Control-Allow-Origin", "*");
  return c.json({
    resource: resourceOf(origin),
    resource_name: "swap-item",
    authorization_servers: [origin],
    scopes_supported: [scopeForAllTools],
    bearer_methods_supported: ["header"],
  });
});

function refuse(c: Context<App>, error: unknown) {
  if (!(error instanceof AuthorizationError)) {
    throw error;
  }
  if (error.redirectTo) {
    return c.redirect(error.redirectTo, 303);
  }
  console.warn("OAuth authorization refused", error.code, error.description);
  return c.html(consentUnavailablePage(), 400);
}

function protectConsent(c: Context<App>) {
  const noFormActionSoTheAnswerCanRedirectToTheApp = "";
  protect(c, "", false, noFormActionSoTheAnswerCanRedirectToTheApp);
}

oauth.get(authorizePath, async (c) => {
  protectConsent(c);
  const api = oauthOf(c);
  let request: AuthRequest;
  try {
    request = await api.parseAuthRequest(c.req.raw);
  } catch (error) {
    return refuse(c, error);
  }
  const app = appAt(request.redirectUri);
  if (!app) {
    return c.html(consentUnavailablePage(), 400);
  }
  const { pathname, search } = new URL(c.req.url);
  const returnTo = pathname + search;
  const owner = await viewer(c);
  if (!owner) {
    return c.html(loginPage(returnTo, { app }));
  }
  const { handle, headers } = await api.beginConsent(request);
  for (const cookie of headers.getSetCookie()) {
    c.header("Set-Cookie", cookie, { append: true });
  }
  const email = await services(c.env.DB, c.env.PHOTOS).account.email(owner);
  return c.html(consentPage({ app, email, handle, returnTo }));
});

oauth.post(authorizePath, async (c) => {
  protectConsent(c);
  const owner = await viewer(c);
  if (!sameOrigin(c) || !owner) {
    return c.html(consentUnavailablePage(), 403);
  }
  const { handle, answer } = await c.req.parseBody();
  const api = oauthOf(c);
  try {
    const consent = typeof handle === "string" ? handle : "";
    if (answer !== "allow") {
      const denied = await api.denyConsent(c.req.raw, consent);
      return redirect(denied.redirectTo, denied.headers);
    }
    const { request, headers } = await api.approveConsent(c.req.raw, consent, {
      scope: [scopeForAllTools],
    });
    const { redirectTo } = await api.completeAuthorization({
      request,
      userId: owner,
      scope: request.scope,
      metadata: { app: appAt(request.redirectUri) },
      props: {},
    });
    return redirect(redirectTo, headers);
  } catch (error) {
    return refuse(c, error);
  }
});

function redirect(location: string, headers: Headers) {
  headers.set("Location", location);
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(null, { status: 303, headers });
}

oauth.all("/oauth/*", (c) => serve(c));
oauth.all("/.well-known/*", (c) => serve(c));

function serve(c: Context<App>) {
  return authorizationServer(new URL(c.req.url).origin).fetch(
    c.req.raw,
    withRecords(c),
    workerContext(c),
  );
}
