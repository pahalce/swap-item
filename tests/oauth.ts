import { object, parse, string } from "valibot";
import app from "../src/index.ts";
import { cookies, origin } from "./google.ts";

export const chatgpt = "https://chatgpt.com/connector_platform_oauth_redirect";
export const muse = "https://agent.meta.ai/api/hatch/oauth/callback";
const tokens = object({ access_token: string(), refresh_token: string() });

/** 利用者のAIとして、Workerの公開された入口だけを使って接続する。 */
export function oauthClient(env: () => object) {
  // Workers以外の環境では、応答後も続ける処理を待たない。
  const context = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} };
  const request = (path: string, init: RequestInit = {}) =>
    app.request(new URL(path, origin).href, init, env(), context);

  function register(redirectUri: string) {
    return request("/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "名乗りは自由",
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
      }),
    });
  }
  /** AIが人のブラウザで開くURL。 */
  async function authorizePath(redirectUri = chatgpt) {
    const { client_id } = parse(
      object({ client_id: string() }),
      await (await register(redirectUri)).json(),
    );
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
  /** 同意画面を開いて答える。 */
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
  /** ログイン済みの人が許可し、AIがトークンを受け取るまで。 */
  async function connect(session: string, redirectUri = chatgpt) {
    const { path, client, verifier } = await authorizePath(redirectUri);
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
    return request("/mcp", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
  }
  return { request, register, authorizePath, answer, token, connect, refresh, mcp, tokens };
}
