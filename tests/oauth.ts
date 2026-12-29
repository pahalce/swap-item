import { boolean, object, optional, parse, safeParse, string, tuple } from "valibot";
import app from "./app.ts";
import { cookies, origin } from "./google.ts";

export const chatgpt = "https://chatgpt.com/connector_platform_oauth_redirect";
export const claude = "https://claude.ai/api/mcp/auth_callback";
export const grokBot = "https://www.cursor.com/agents/mcp/oauth/callback";
export const grokBotRegisters = [
  "cursor://anysphere.cursor-mcp/oauth/callback",
  grokBot,
  "http://localhost:8787/callback",
];
export const muse = "https://muse.ai/api/hatch/oauth/callback";
const tokens = object({ access_token: string(), refresh_token: string() });

export function mcpRequest(env: object, token: string, method: string, params: unknown) {
  return app.request(
    origin + "/mcp",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    },
    env,
  );
}

const toolAnswer = object({
  result: object({
    content: tuple([object({ text: string() })]),
    isError: optional(boolean()),
  }),
});

export async function callTool(env: object, token: string, name: string, args?: unknown) {
  const response = await mcpRequest(env, token, "tools/call", { name, arguments: args });
  const data = await response.json();
  const answer = safeParse(toolAnswer, data);
  if (!answer.success) {
    throw new Error(JSON.stringify(data));
  }
  const { content, isError } = answer.output.result;
  return isError ? { rejected: content[0].text } : (JSON.parse(content[0].text) as unknown);
}

export async function authorizePathAs(client_id: string, redirectUri: string) {
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const path =
    "/oauth/authorize?" +
    new URLSearchParams({
      response_type: "code",
      client_id,
      redirect_uri: redirectUri,
      state: "client-state",
      code_challenge: new Uint8Array(digest).toBase64({
        alphabet: "base64url",
        omitPadding: true,
      }),
      code_challenge_method: "S256",
      resource: origin + "/mcp",
    }).toString();
  return { path, client: { client_id, redirect_uri: redirectUri }, verifier };
}

export function oauthClient(env: () => object) {
  const context = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} };
  const request = (path: string, init: RequestInit = {}) =>
    app.request(new URL(path, origin).href, init, env(), context);

  function register(...redirectUris: Array<string>) {
    return request("/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "名乗りは自由",
        redirect_uris: redirectUris,
        token_endpoint_auth_method: "none",
      }),
    });
  }
  async function authorizePath(redirectUri = chatgpt, registered = [redirectUri]) {
    const { client_id } = parse(
      object({ client_id: string() }),
      await (await register(...registered)).json(),
    );
    return authorizePathAs(client_id, redirectUri);
  }
  async function answer(path: string, session: string, answer: "allow" | "deny") {
    const page = await request(path, { headers: { Cookie: session } });
    const handle = /name="handle" value="([^"]+)"/u.exec(await page.text())?.[1] ?? "";
    return request("/oauth/authorize", {
      method: "POST",
      headers: { Cookie: [session, cookies(page)].join("; "), Origin: origin },
      body: new URLSearchParams({ handle, answer }),
    });
  }
  function token(form: Record<string, string>) {
    return request("/oauth/token", { method: "POST", body: new URLSearchParams(form) });
  }
  async function connect(session: string, redirectUri = chatgpt) {
    return finish(session, await authorizePath(redirectUri));
  }
  async function finish(
    session: string,
    { path, client, verifier }: Awaited<ReturnType<typeof authorizePathAs>>,
  ) {
    const allowed = await answer(path, session, "allow");
    const code = new URL(allowed.headers.get("Location") ?? "").searchParams.get("code") ?? "";
    const form = { grant_type: "authorization_code", code, code_verifier: verifier, ...client };
    const issued = parse(tokens, await (await token(form)).json());
    return { ...issued, ...client };
  }
  function refresh(client: { client_id: string }, refreshToken: string) {
    return token({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: client.client_id,
    });
  }
  function mcp(accessToken: string, name: string, args: object = {}) {
    return mcpRequest(env(), accessToken, "tools/call", { name, arguments: args });
  }
  return { request, register, authorizePath, answer, token, connect, finish, refresh, mcp, tokens };
}
