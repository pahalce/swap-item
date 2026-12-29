import { parse } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { googleEnv } from "../tests/fake-google.ts";
import { cookies, origin, setupGoogle } from "../tests/google.ts";
import {
  authorizePathAs,
  chatgpt,
  claude,
  grokBot,
  grokBotRegisters,
  muse,
  oauthClient,
} from "../tests/oauth.ts";

const d1 = setupTestD1();
const google = setupGoogle();
const env = () => ({ DB: d1.db, PHOTOS: d1.photos, ...googleEnv });
const ai = oauthClient(env);

const days = 24 * 60 * 60 * 1000;
const open = async (path: string, session: string) =>
  (await ai.request(path, { headers: { Cookie: session } })).text();
const works = async (token: string) => (await ai.mcp(token, "list_items")).status;
const connectionOf = async (session: string) =>
  /name="connection" value="([^"]+)"/u.exec(await open("/account", session))?.[1] ?? "";
const disconnect = (session: string, connection: string, from = origin) =>
  ai.request("/account/disconnect", {
    method: "POST",
    headers: { Cookie: session, Origin: from },
    body: new URLSearchParams({ connection }),
  });

afterEach(() => {
  vi.useRealTimers();
});

describe("AIからの接続の開始", () => {
  it("トークンなしでMCPを呼んだ時、認証の始め方を機械が読める形で返すこと", async () => {
    const responses = await Promise.all([
      ai.request("/mcp", { method: "POST" }),
      ai.request("/mcp"),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.headers.get("WWW-Authenticate")).toContain(
        `resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
      );
    }
  });

  it("案内された場所を順に読んだ時、登録・認可・トークンの窓口が分かること", async () => {
    const resource = await (await ai.request("/.well-known/oauth-protected-resource/mcp")).json();
    const server = await (await ai.request("/.well-known/oauth-authorization-server")).json();

    expect(resource).toMatchObject({
      resource: origin + "/mcp",
      authorization_servers: [origin],
      scopes_supported: ["swap"],
    });
    expect(server).toMatchObject({
      issuer: origin,
      authorization_endpoint: origin + "/oauth/authorize",
      token_endpoint: origin + "/oauth/token",
      registration_endpoint: origin + "/oauth/register",
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
    });
  });

  it.each([
    "https://evil.example/callback",
    "https://evil.example/chatgpt.com",
    "https://notmeta.ai/callback",
  ])("%s へ戻るアプリが登録した時、拒否し戻り先を記録すること", async (redirectUri) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await ai.register(redirectUri);

    expect(response.status).toBe(400);
    expect(JSON.stringify(warn.mock.calls)).toContain(redirectUri);
    warn.mockRestore();
  });
});

describe("Museの固定のクライアントID", () => {
  it.each([muse, "https://muse.ai/api/hatch/oauth/callback"])(
    "登録せずに muse でつなぎ %s へ戻る時、ツールを使えること",
    async (redirectUri) => {
      const session = await google.signIn(env());

      const connected = await ai.finish(session, await authorizePathAs("muse", redirectUri));

      expect(await works(connected.access_token)).toBe(200);
    },
  );

  it("muse を名乗ってMuse以外へ戻ろうとした時、つながせないこと", async () => {
    const session = await google.signIn(env());
    const { path } = await authorizePathAs("muse", chatgpt);

    const response = await ai.request(path, { headers: { Cookie: session } });

    expect(response.status).toBe(400);
    expect(response.headers.get("Location")).toBeNull();
  });
});

describe("同意", () => {
  it.each([
    { name: "Claude", redirectUri: claude, registered: [claude] },
    { name: "Grok Bot（Cursor）", redirectUri: grokBot, registered: grokBotRegisters },
  ])("$name からつないだ時、名前が出て、許可を返すこと", async (app) => {
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath(app.redirectUri, app.registered);

    const page = await open(path, session);
    const allowed = await ai.answer(path, session, "allow");

    const location = new URL(allowed.headers.get("Location") ?? "");
    expect(page).toContain(`${app.name}とつなぐ`);
    expect(location.origin + location.pathname).toBe(app.redirectUri);
    expect(location.searchParams.get("code")).toBeTruthy();
  });

  it("Grok Botが、ほかのアプリも名乗れる戻り先を求めた時、つながせないこと", async () => {
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath(
      "cursor://anysphere.cursor-mcp/oauth/callback",
      grokBotRegisters,
    );

    const response = await ai.request(path, { headers: { Cookie: session } });

    expect(response.status).toBe(400);
    expect(response.headers.get("Location")).toBeNull();
  });

  it("パソコンのAIが、登録と違うポートで待ち受けた時、そのポートへ許可を返すこと", async () => {
    const session = await google.signIn(env(), "taro");
    const { path } = await ai.authorizePath("http://127.0.0.1/callback/abc");
    const listening = path.replace("127.0.0.1", "127.0.0.1%3A54321");

    const allowed = await ai.answer(listening, session, "allow");

    const location = new URL(allowed.headers.get("Location") ?? "");
    expect(location.origin + location.pathname).toBe("http://127.0.0.1:54321/callback/abc");
    expect(location.searchParams.get("code")).toBeTruthy();
  });

  it("未ログインの人が接続を始めた時、ログインを経て同意画面へ進めること", async () => {
    const { path } = await ai.authorizePath();

    const page = await open(path, "");
    const start = /href="(\/login\/google[^"]+)"/u.exec(page)?.[1] ?? "";
    const started = await ai.request(start.replaceAll("&amp;", "&"));
    const done = await ai.request(google.approve(started.headers.get("Location") ?? ""), {
      headers: { Cookie: cookies(started) },
    });

    expect(page).toContain("ChatGPTとつなぐ");
    expect(done.headers.get("Location")).toBe(path);
  });

  it("同意画面を開いた時、つなぐAIと自分のアカウント、できることが分かること", async () => {
    const session = await google.signIn(env(), "taro");
    const { path } = await ai.authorizePath(muse);

    const response = await ai.request(path, { headers: { Cookie: session } });

    const page = await response.text();
    expect(page).toContain("Museとつなぐ");
    expect(page).toContain("taro@example.com");
    expect(page).toContain("交換するかどうかの返事（取り消せません）");
    expect(page).not.toContain("名乗りは自由");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("同意画面を開いた時、送信後にAIへ転送できるよう、フォームの送信先を制限しないこと", async () => {
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath();

    const response = await ai.request(path, { headers: { Cookie: session } });

    expect(response.headers.get("Content-Security-Policy")).not.toContain("form-action");
  });

  it("許可した時、AIへ認可コードと元のstateを返すこと", async () => {
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath();

    const response = await ai.answer(path, session, "allow");

    const location = new URL(response.headers.get("Location") ?? "");
    expect(location.origin + location.pathname).toBe(chatgpt);
    expect(location.searchParams.get("state")).toBe("client-state");
    expect(location.searchParams.get("iss")).toBe(origin);
    expect(location.searchParams.get("code")).toBeTruthy();
  });

  it("キャンセルした時、AIへ拒否を伝え、接続が作られないこと", async () => {
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath();

    const response = await ai.answer(path, session, "deny");

    const location = new URL(response.headers.get("Location") ?? "");
    expect(location.origin + location.pathname).toBe(chatgpt);
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.has("code")).toBe(false);
    expect(await open("/account", session)).toContain("まだありません");
  });

  it("同意画面を開いていないブラウザから許可が送られた時、接続を作らないこと", async () => {
    const victim = await google.signIn(env());
    const { path } = await ai.authorizePath();
    const attacker = await google.signIn(env(), "attacker");
    const page = await open(path, attacker);
    const handle = /name="handle" value="([^"]+)"/u.exec(page)?.[1] ?? "";

    const response = await ai.request("/oauth/authorize", {
      method: "POST",
      headers: { Cookie: victim, Origin: origin },
      body: new URLSearchParams({ handle, answer: "allow" }),
    });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain("接続できませんでした");
    expect(await open("/account", victim)).toContain("まだありません");
  });

  it("登録と違う戻り先が指定された時、転送せずに断ること", async () => {
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath();
    const url = new URL(path, origin);
    url.searchParams.set("redirect_uri", "https://evil.example/");

    const response = await ai.request(url.href, { headers: { Cookie: session } });

    expect(response.status).toBe(400);
    expect(response.headers.get("Location")).toBeNull();
  });
});

describe("接続したAIの操作", () => {
  it("別の人のAIが撮影のIDを指定した時、存在しない場合と同じ理由で断ること", async () => {
    const mine = await ai.connect(await google.signIn(env(), "taro"));
    const other = await ai.connect(await google.signIn(env(), "hanako"));
    const prepared = await (await ai.mcp(mine.access_token, "prepare_item")).text();
    const captureId = /captureId\\":\\"([a-f0-9]{64})/u.exec(prepared)?.[1] ?? "";

    const [found, missing] = await Promise.all([
      ai.mcp(other.access_token, "get_capture_video", { captureId }),
      ai.mcp(other.access_token, "get_capture_video", { captureId: "f".repeat(64) }),
    ]);

    expect(captureId).toHaveLength(64);
    expect(await found.json()).toEqual(await missing.json());
  });

  it("ログアウトした時も、AIとの接続は続くこと", async () => {
    const session = await google.signIn(env());
    const { access_token } = await ai.connect(session);

    await ai.request("/logout", { method: "POST", headers: { Cookie: session, Origin: origin } });

    expect(await works(access_token)).toBe(200);
  });

  it("別のサイト向けのトークンを使った時、拒否すること", async () => {
    const { access_token } = await ai.connect(await google.signIn(env()));

    const response = await ai.request("https://other.test/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer " + access_token },
    });

    expect(response.status).toBe(401);
  });
});

describe("接続の維持", () => {
  it("1時間が過ぎた時、更新して使い続けられること", async () => {
    const connection = await ai.connect(await google.signIn(env()));
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + days / 24 + 1000 });
    const expired = await works(connection.access_token);

    const response = await ai.refresh(connection, connection.refresh_token);

    expect(expired).toBe(401);
    const { access_token } = parse(ai.tokens, await response.json());
    expect(await works(access_token)).toBe(200);
  });

  it("更新の応答を受け取れず同じトークンでやり直した時、接続が切れないこと", async () => {
    const connection = await ai.connect(await google.signIn(env()));
    await ai.refresh(connection, connection.refresh_token);

    const response = await ai.refresh(connection, connection.refresh_token);

    const { access_token } = parse(ai.tokens, await response.json());
    expect(await works(access_token)).toBe(200);
  });

  it("90日以内に使い続けた時は接続が続き、90日使わなかった時は切れること", async () => {
    const connection = await ai.connect(await google.signIn(env()));
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start + 80 * days });
    const renewed = parse(
      ai.tokens,
      await (await ai.refresh(connection, connection.refresh_token)).json(),
    );

    vi.setSystemTime(start + 160 * days);
    const used = await ai.refresh(connection, renewed.refresh_token);
    const latest = parse(ai.tokens, await used.json());
    vi.setSystemTime(start + 251 * days);
    const unused = await ai.refresh(connection, latest.refresh_token);

    expect(used.status).toBe(200);
    expect(await unused.json()).toMatchObject({ error: "invalid_grant" });
  });

  it("40日目に更新してから89日使わなかった時、更新して使い続けられること", async () => {
    const connection = await ai.connect(await google.signIn(env()));
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start + 40 * days });
    const renewed = parse(
      ai.tokens,
      await (await ai.refresh(connection, connection.refresh_token)).json(),
    );
    vi.setSystemTime(start + 129 * days);

    const response = await ai.refresh(connection, renewed.refresh_token);

    const { access_token } = parse(ai.tokens, await response.json());
    expect(await works(access_token)).toBe(200);
  });
});

describe("接続の解除", () => {
  it("解除した時、そのAIだけがすぐに使えなくなり、更新もできないこと", async () => {
    const session = await google.signIn(env());
    const first = await ai.connect(session, muse);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2000 });
    const latest = await ai.connect(session, chatgpt);
    const page = await open("/account", session);

    await disconnect(session, await connectionOf(session));

    expect(page).toContain("Muse");
    expect(await works(latest.access_token)).toBe(401);
    expect((await ai.refresh(latest, latest.refresh_token)).status).toBe(400);
    expect(await works(first.access_token)).toBe(200);
    expect(await open("/account", session)).not.toContain("ChatGPTとの接続");
  });

  it("他人の接続のIDや外部サイトから解除を求められた時、接続が続くこと", async () => {
    const session = await google.signIn(env(), "taro");
    const { access_token } = await ai.connect(session);
    const connection = await connectionOf(session);
    const stranger = await google.signIn(env(), "stranger");

    await disconnect(stranger, connection);
    const crossSite = await disconnect(session, connection, "https://evil.example");

    expect(crossSite.status).toBe(403);
    expect(await works(access_token)).toBe(200);
  });
});
