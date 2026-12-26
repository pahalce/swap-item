import { object, parse, string } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { googleEnv } from "../tests/fake-google.ts";
import { cookies, origin, setupGoogle } from "../tests/google.ts";
import { chatgpt, muse, oauthClient } from "../tests/oauth.ts";
import { postVideo } from "../tests/video.ts";
import { services } from "./composition.ts";

const d1 = setupTestD1();
const google = setupGoogle();
const env = () => ({ DB: d1.db, PHOTOS: d1.photos, ...googleEnv });
const ai = oauthClient(env);

const days = 24 * 60 * 60 * 1000;
const open = async (path: string, session: string) =>
  (await ai.request(path, { headers: { Cookie: session } })).text();
const works = async (token: string) => (await ai.mcp(token, "list_items")).status;
async function disconnect(session: string, from = origin) {
  const connection = /name="connection" value="([^"]+)"/u.exec(
    await open("/account", session),
  )?.[1];
  return ai.request("/account/disconnect", {
    method: "POST",
    headers: { Cookie: session, Origin: from },
    body: new URLSearchParams({ connection: connection ?? "" }),
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("AIからの接続の開始", () => {
  it("トークンなしでMCPを呼んだ時、認証の始め方を機械が読める形で返すこと", async () => {
    // Act
    const responses = await Promise.all([
      ai.request("/mcp", { method: "POST" }),
      ai.request("/mcp"),
      ai.request("/api/list_items", { method: "POST" }),
    ]);

    // Assert
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.headers.get("WWW-Authenticate")).toContain(
        `resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
      );
    }
  });

  it("案内された場所を順に読んだ時、登録・認可・トークンの窓口が分かること", async () => {
    // Act
    const resource = await (await ai.request("/.well-known/oauth-protected-resource/mcp")).json();
    const server = await (await ai.request("/.well-known/oauth-authorization-server")).json();

    // Assert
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

  it.each([chatgpt, "https://chatgpt.com/connector/oauth/abc", muse])(
    "%s へ戻るAIが登録した時、受け付けること",
    async (redirectUri) => {
      // Act
      const response = await ai.register(redirectUri);

      // Assert
      expect(response.status).toBe(201);
    },
  );

  it.each([
    "https://evil.example/callback",
    "https://chatgpt.com.evil.example/callback",
    "https://evil.example/chatgpt.com",
    "https://notmeta.ai/callback",
  ])("%s へ戻るアプリが登録した時、拒否し戻り先を記録すること", async (redirectUri) => {
    // Arrange
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    // Act
    const response = await ai.register(redirectUri);

    // Assert
    expect(response.status).toBe(400);
    expect(JSON.stringify(warn.mock.calls)).toContain(redirectUri);
    warn.mockRestore();
  });

  it("Googleの設定がない環境で呼んだ時、OAuthを案内しないこと", async () => {
    // Arrange
    const keysOnly = oauthClient(() => ({ DB: d1.db }));

    // Act
    const metadata = await keysOnly.request("/.well-known/oauth-protected-resource/mcp");
    const denied = await keysOnly.request("/mcp", { method: "POST" });

    // Assert
    expect(metadata.status).toBe(404);
    expect(denied.headers.get("WWW-Authenticate")).not.toContain("resource_metadata");
  });
});

describe("同意", () => {
  it("未ログインの人が接続を始めた時、ログインを経て同意画面へ進めること", async () => {
    // Arrange
    const { path } = await ai.authorizePath();

    // Act
    const page = await open(path, "");
    const start = /href="(\/login\/google[^"]+)"/u.exec(page)?.[1] ?? "";
    const started = await ai.request(start.replaceAll("&amp;", "&"));
    const done = await ai.request(google.approve(started.headers.get("Location") ?? ""), {
      headers: { Cookie: cookies(started) },
    });

    // Assert
    expect(page).toContain("ChatGPTとつなぐ");
    expect(page).not.toContain("発行済みの鍵");
    expect(done.headers.get("Location")).toBe(path);
  });

  it("同意画面を開いた時、つなぐAIと自分のアカウント、できることが分かること", async () => {
    // Arrange
    const session = await google.signIn(env(), "taro");
    const { path } = await ai.authorizePath(muse);

    // Act
    const response = await ai.request(path, { headers: { Cookie: session } });

    // Assert
    const page = await response.text();
    expect(page).toContain("Museとつなぐ");
    expect(page).toContain("taro@example.com");
    expect(page).toContain("承認すると取り消せません");
    expect(page).not.toContain("名乗りは自由");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    // Chromeは、フォームの送信後の転送先にもform-actionを適用する。
    expect(response.headers.get("Content-Security-Policy")).not.toContain("form-action");
  });

  it("許可した時、AIへ認可コードと元のstateを返すこと", async () => {
    // Arrange
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath();

    // Act
    const response = await ai.answer(path, session, "allow");

    // Assert
    const location = new URL(response.headers.get("Location") ?? "");
    expect(location.origin + location.pathname).toBe(chatgpt);
    expect(location.searchParams.get("state")).toBe("client-state");
    expect(location.searchParams.get("iss")).toBe(origin);
    expect(location.searchParams.get("code")).toBeTruthy();
  });

  it("キャンセルした時、AIへ拒否を伝え、接続が作られないこと", async () => {
    // Arrange
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath();

    // Act
    const response = await ai.answer(path, session, "deny");

    // Assert
    const location = new URL(response.headers.get("Location") ?? "");
    expect(location.origin + location.pathname).toBe(chatgpt);
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.has("code")).toBe(false);
    expect(await open("/account", session)).toContain("まだありません");
  });

  it("同意画面を開いていないブラウザから許可が送られた時、接続を作らないこと", async () => {
    // Arrange
    const victim = await google.signIn(env());
    const { path } = await ai.authorizePath();
    const attacker = await google.signIn(env(), "attacker");
    const page = await open(path, attacker);
    const handle = /name="handle" value="([^"]+)"/u.exec(page)?.[1] ?? "";

    // Act
    const response = await ai.request("/oauth/authorize", {
      method: "POST",
      headers: { Cookie: victim, Origin: origin },
      body: new URLSearchParams({ handle, answer: "allow" }),
    });

    // Assert
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("接続できませんでした");
    expect(await open("/account", victim)).toContain("まだありません");
  });

  it("登録と違う戻り先が指定された時、転送せずに断ること", async () => {
    // Arrange
    const session = await google.signIn(env());
    const { path } = await ai.authorizePath();
    const url = new URL(path, origin);
    url.searchParams.set("redirect_uri", "https://evil.example/");

    // Act
    const response = await ai.request(url.href, { headers: { Cookie: session } });

    // Assert
    expect(response.status).toBe(400);
    expect(response.headers.get("Location")).toBeNull();
  });
});

describe("接続したAIの操作", () => {
  it("接続した時、AIが撮影から登録まで行い、本人のWeb画面に出ること", async () => {
    // Arrange
    const session = await google.signIn(env());
    const { access_token } = await ai.connect(session);
    const call = async (name: string, args: object = {}) =>
      (
        await ai.request("/api/" + name, {
          method: "POST",
          headers: { Authorization: "Bearer " + access_token },
          body: JSON.stringify(args),
        })
      ).json();
    const { captureId, captureUrl } = parse(
      object({ captureId: string(), captureUrl: string() }),
      await call("prepare_item"),
    );
    await postVideo({ DB: d1.db, PHOTOS: d1.photos }, captureUrl);
    const { videoUrl } = parse(
      object({ videoUrl: string() }),
      await call("get_capture_video", { captureId }),
    );
    await (await ai.request(videoUrl)).arrayBuffer();
    const videoAnalysis = { title: "文庫本", description: "読み終えた本", tags: ["本"] };
    const { confirmationId } = parse(
      object({ confirmationId: string() }),
      await call("review_item", { captureId, videoAnalysis }),
    );

    // Act
    const item = await call("register_item", { captureId, confirmationId, confirmed: true });

    // Assert
    expect(item).toMatchObject({ title: "文庫本", status: "draft" });
    expect(await open("/items/mine", session)).toContain("文庫本");
  });

  it("別の人のAIが撮影のIDを指定した時、存在しない場合と同じ理由で断ること", async () => {
    // Arrange
    const mine = await ai.connect(await google.signIn(env(), "taro"));
    const other = await ai.connect(await google.signIn(env(), "hanako"));
    const prepared = await (await ai.mcp(mine.access_token, "prepare_item")).text();
    const captureId = /captureId\\":\\"([a-f0-9]{64})/u.exec(prepared)?.[1] ?? "";

    // Act
    const [found, missing] = await Promise.all([
      ai.mcp(other.access_token, "get_capture_video", { captureId }),
      ai.mcp(other.access_token, "get_capture_video", { captureId: "f".repeat(64) }),
    ]);

    // Assert
    expect(captureId).toHaveLength(64);
    expect(await found.json()).toEqual(await missing.json());
  });

  it("ログアウトした時も、AIとの接続は続くこと", async () => {
    // Arrange
    const session = await google.signIn(env());
    const { access_token } = await ai.connect(session);

    // Act
    await ai.request("/logout", { method: "POST", headers: { Cookie: session, Origin: origin } });

    // Assert
    expect(await works(access_token)).toBe(200);
  });

  it("別のサイト向けのトークンを使った時、拒否すること", async () => {
    // Arrange
    const { access_token } = await ai.connect(await google.signIn(env()));

    // Act
    const response = await ai.request("https://other.test/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer " + access_token },
    });

    // Assert
    expect(response.status).toBe(401);
  });
});

describe("接続の維持", () => {
  it("1時間が過ぎた時、更新して使い続けられること", async () => {
    // Arrange
    const connection = await ai.connect(await google.signIn(env()));
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + days / 24 + 1000 });
    const expired = await works(connection.access_token);

    // Act
    const response = await ai.refresh(connection, connection.refresh_token);

    // Assert
    expect(expired).toBe(401);
    const { access_token } = parse(ai.tokens, await response.json());
    expect(await works(access_token)).toBe(200);
  });

  it("更新の応答を受け取れず同じトークンでやり直した時、接続が切れないこと", async () => {
    // Arrange
    const connection = await ai.connect(await google.signIn(env()));
    await ai.refresh(connection, connection.refresh_token);

    // Act
    const response = await ai.refresh(connection, connection.refresh_token);

    // Assert
    const { access_token } = parse(ai.tokens, await response.json());
    expect(await works(access_token)).toBe(200);
  });

  it("90日以内に使い続けた時は接続が続き、90日使わなかった時は切れること", async () => {
    // Arrange
    const connection = await ai.connect(await google.signIn(env()));
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start + 80 * days });
    const renewed = parse(
      ai.tokens,
      await (await ai.refresh(connection, connection.refresh_token)).json(),
    );

    // Act
    vi.setSystemTime(start + 160 * days);
    const used = await ai.refresh(connection, renewed.refresh_token);
    const latest = parse(ai.tokens, await used.json());
    vi.setSystemTime(start + 251 * days);
    const unused = await ai.refresh(connection, latest.refresh_token);

    // Assert
    expect(used.status).toBe(200);
    expect(unused.status).toBeGreaterThanOrEqual(400);
  });

  it("定期実行の時、期限が切れた接続の記録だけを消すこと", async () => {
    // Arrange
    await ai.connect(await google.signIn(env()));
    const count = () => d1.db.prepare("SELECT count(*) n FROM oauth_records").first<number>("n");
    await services(d1.db).oauthRecords.purge();
    const live = await count();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 200 * days });

    // Act
    await services(d1.db).oauthRecords.purge();

    // Assert
    expect(live).toBeGreaterThan(0);
    expect(await count()).toBe(0);
  });
});

describe("接続の解除", () => {
  it("解除した時、そのAIだけがすぐに使えなくなり、更新もできないこと", async () => {
    // Arrange
    const session = await google.signIn(env());
    const first = await ai.connect(session, muse);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2000 });
    const latest = await ai.connect(session, chatgpt);
    const page = await open("/account", session);

    // Act
    await disconnect(session);

    // Assert
    expect(page).toContain("Muse");
    expect(await works(latest.access_token)).toBe(401);
    expect((await ai.refresh(latest, latest.refresh_token)).status).toBe(400);
    expect(await works(first.access_token)).toBe(200);
    expect(await open("/account", session)).not.toContain("ChatGPTとの接続");
  });

  it("他人の接続のIDや外部サイトから解除を求められた時、接続が続くこと", async () => {
    // Arrange
    const session = await google.signIn(env(), "taro");
    const { access_token } = await ai.connect(session);
    const id =
      /name="connection" value="([^"]+)"/u.exec(await open("/account", session))?.[1] ?? "";
    const stranger = await google.signIn(env(), "stranger");

    // Act
    await ai.request("/account/disconnect", {
      method: "POST",
      headers: { Cookie: stranger, Origin: origin },
      body: new URLSearchParams({ connection: id }),
    });
    const crossSite = await disconnect(session, "https://evil.example");

    // Assert
    expect(crossSite.status).toBe(403);
    expect(await works(access_token)).toBe(200);
  });
});
