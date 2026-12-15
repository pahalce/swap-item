import {
  OAuthAuthorizationServer,
  OAuthResourceServer,
  OAuthError,
  insufficientScope,
} from "@cloudflare/workers-oauth-provider";
import { createDb } from "../adapters/outbound/d1/client.ts";
import { d1Items } from "../adapters/outbound/d1/items.ts";
import { ownerId } from "../modules/shared/domain.ts";
import { readInventory } from "../adapters/inbound/read-mcp.ts";
import { parse, object, string } from "valibot";
import { identities } from "../composition.ts";
import type { GoogleConfig } from "./google.ts";
export type AuthBindings = Env &
  GoogleConfig & { OAUTH_KV: KVNamespace; MCP_REDIRECT_URIS: string };
type Bindings = AuthBindings;
export const scope = "items:read";
export const endpoint = "/oauth/mcp";
export function protocol(env: Bindings, tokenRequest?: Request) {
  const issuer = env.AUTH_ORIGIN;
  const resource = issuer + endpoint;
  const allowed = env.MCP_REDIRECT_URIS.split(/\s+/u).filter((uri) => uri.startsWith("https://"));
  const server = new OAuthAuthorizationServer<Bindings>({
    issuer,
    resources: [resource],
    clientIdMetadataDocumentEnabled: false,
    onError: ({ status, code }) => {
      console.warn("OAuth request rejected", status, code);
    },
    authorizeEndpoint: "/oauth/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: [scope],
    accessTokenTTL: 300,
    refreshTokenTTL: 86_400,
    clientRegistrationCallback({ clientMetadata }) {
      const redirects = clientMetadata.redirect_uris;
      if (
        !Array.isArray(redirects) ||
        !redirects.length ||
        !redirects.every((uri) => typeof uri === "string" && allowed.includes(uri))
      ) {
        return { description: "Redirect URI is not registered for this deployment." };
      }
    },
    async tokenExchangeCallback({ env, userId, clientId, props, grantType }) {
      const generation = parse(object({ generation: string() }), props).generation;
      const form = await tokenRequest?.formData();
      const credential = form?.get(grantType === "authorization_code" ? "code" : "refresh_token");
      if (typeof credential !== "string") {
        throw new OAuthError("invalid_grant", { description: "Credential unavailable." });
      }
      if (!(await identities(env.DB).redeem(userId, clientId, generation, credential))) {
        throw new OAuthError("invalid_grant", { description: "Credential already used." });
      }
      return {};
    },
  });
  const protectedServer = new OAuthResourceServer<Bindings, { generation: string }>({
    resourceMetadata: { resource, authorization_servers: [issuer] },
    requiredScopes: [scope],
    validateToken: (env) => async (audience, token) => {
      const verified = await server.validateToken<{ generation: string }>(audience, token, env);
      return verified &&
        (await identities(env.DB).connected(
          verified.userId,
          verified.clientId,
          verified.props.generation,
        ))
        ? verified
        : null;
    },
    handler: {
      async fetch(request, env, ctx) {
        if (!ctx.auth.scope.includes(scope)) {
          return insufficientScope(ctx.auth, [scope]);
        }
        const userId = ctx.auth.userId;
        if (!userId) {
          return new Response(null, { status: 401 });
        }
        return readInventory(request, () =>
          d1Items(createDb(env.DB)).inventory(parse(ownerId, userId)),
        );
      },
    },
  });
  return { server, protectedServer, resource, allowed };
}
