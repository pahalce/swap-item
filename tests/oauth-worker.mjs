// Run against the built Worker. The outbound service intercepts every fetch.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const origin = "https://swap.test";
const resource = origin + "/oauth/mcp";
const redirect = "https://client.test/callback";
const clientId = "test-id";
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...pair.publicKey.export({ format: "jwk" }), kid: "fixture", alg: "RS256" };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const digest = (value) => createHash("sha256").update(value).digest("base64url");
const random = () => randomBytes(32).toString("base64url");

const cookie = (response, name) =>
  response.headers
    .getSetCookie()
    .map((v) => v.split(";")[0])
    .find((v) => v.startsWith(name + "=")) ?? "";

await test("Google login, OAuth consent, inventory and disconnect through the Worker", async (t) => {
  const codes = new Map();
  const root = resolve(".cloudflare/output/v1/workers/default/bundle");
  const files = [
    "index.js",
    ...readdirSync(root + "/assets")
      .filter((name) => name.endsWith(".js"))
      .map((name) => "assets/" + name),
  ];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modulesRoot: root,
      modules: files.map((path) => ({
        type: "ESModule",
        path: root + "/" + path,
        contents: readFileSync(root + "/" + path, "utf8"),
      })),
      compatibilityDate: "2026-12-08",
      d1Databases: ["DB"],
      kvNamespaces: ["OAUTH_KV"],
      bindings: {
        AUTH_ORIGIN: origin,
        GOOGLE_CLIENT_ID: clientId,
        GOOGLE_CLIENT_SECRET: random(),
        MCP_REDIRECT_URIS: redirect,
      },
      outboundService: async (req) => {
        if (req.url === "https://www.googleapis.com/oauth2/v3/certs") {
          return Response.json({ keys: [jwk] });
        }
        assert.equal(req.url, "https://oauth2.googleapis.com/token");
        const form = await req.formData();
        const code = codes.get(form.get("code"));
        assert.ok(code);
        assert.equal(digest(form.get("code_verifier")), code.challenge);
        const now = Math.floor(Date.now() / 1000);
        const payload = encode({
          sub: "dummy-google-user",
          iss: "https://accounts.google.com",
          aud: clientId,
          nonce: code.nonce,
          iat: now,
          exp: now + 300,
          ...code.claims,
        });
        const signed = encode({ alg: "RS256", kid: "fixture" }) + "." + payload;
        return Response.json({
          id_token:
            signed +
            "." +
            (code.badSignature
              ? randomBytes(256)
              : sign("RSA-SHA256", Buffer.from(signed), pair.privateKey)
            ).toString("base64url"),
          access_token: random(),
          token_type: "Bearer",
        });
      },
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations")
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    for (const stmt of readFileSync("migrations/" + file, "utf8")
      .split("--> statement-breakpoint")
      .filter((s) => s.trim())) {
      await db.prepare(stmt.trim()).run();
    }
  }
  const fetch = (path, init = {}) =>
    mf.dispatchFetch(origin + path, { ...init, redirect: "manual" });
  const post = (path, form, cookie = "", from = origin) =>
    fetch(path, {
      method: "POST",
      headers: { Origin: from, Cookie: cookie },
      body: new URLSearchParams(form),
    });
  const challenge = await fetch("/oauth/mcp", { method: "POST" });
  assert.equal(challenge.status, 401);
  assert.match(challenge.headers.get("WWW-Authenticate"), /resource_metadata/);
  const metadata = await (await fetch("/.well-known/oauth-protected-resource/oauth/mcp")).json();
  assert.equal(metadata.resource, resource);
  const register = async (uri) =>
    fetch("/oauth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Test client",
        redirect_uris: [uri],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
      }),
    });
  assert.equal((await register(redirect + "/other")).status, 400);
  const registered = await register(redirect);
  assert.equal(registered.status, 201);
  const client = (await registered.json()).client_id;
  const verifier = random();
  const params = {
    client_id: client,
    scope: "items:read",
    state: random(),
    response_type: "code",
    resource,
    redirect_uri: redirect,
    code_challenge: digest(verifier),
    code_challenge_method: "S256",
  };
  const authorize = (overrides) =>
    fetch("/oauth/authorize?" + new URLSearchParams({ ...params, ...overrides }));
  for (const overrides of [
    { resource: origin + "/api" },
    { scope: "write" },
    { code_challenge_method: "plain" },
    { redirect_uri: redirect + "/other" },
    { state: "" },
  ]) {
    assert.ok((await authorize(overrides)).status >= 400);
  }
  const consent = await authorize({});
  assert.equal(consent.status, 200);
  const handle = (await consent.text()).match(/name="handle" value="([^"]+)"/)?.[1];
  assert.ok(handle);
  const browser = consent.headers.getSetCookie()[0].split(";")[0];
  assert.equal((await post("/items/auth/consent", { handle, decision: "approve" })).status, 400);
  assert.equal(
    (
      await post(
        "/items/auth/consent",
        { handle, decision: "approve" },
        browser,
        "https://cross.test",
      )
    ).status,
    403,
  );
  const up = await post("/items/auth/consent", { handle, decision: "approve" }, browser);
  assert.equal(up.status, 303);
  const callback = async (start, claims = {}, badSignature = false) => {
    const google = new URL(start.headers.get("Location"));
    const code = random();
    codes.set(code, {
      nonce: google.searchParams.get("nonce"),
      challenge: google.searchParams.get("code_challenge"),
      claims,
      badSignature,
    });
    const path =
      "/items/auth/callback?" +
      new URLSearchParams({ state: google.searchParams.get("state"), code });
    const browser = cookie(start, "__Host-swap-login");
    assert.equal((await fetch(path)).status, 400);
    const response = await fetch(path, { headers: { Cookie: browser } });
    assert.equal((await fetch(path, { headers: { Cookie: browser } })).status, 400);
    return response;
  };
  for (const claims of [
    { nonce: "wrong" },
    { iss: "https://other.test" },
    { aud: "wrong" },
    { exp: 1 },
  ]) {
    const start = await post("/items/auth/login", {});
    assert.equal((await callback(start, claims)).status, 400);
  }
  assert.equal((await callback(await post("/items/auth/login", {}), {}, true)).status, 400);
  const expired = await post("/items/auth/login", {});
  await db
    .prepare("UPDATE login_flows SET expires=0 WHERE state=?")
    .bind(new URL(expired.headers.get("Location")).searchParams.get("state"))
    .run();
  assert.equal((await callback(expired)).status, 400);
  const key = randomBytes(32).toString("hex");
  await db
    .prepare("INSERT INTO invitations VALUES (?,?)")
    .bind(createHash("sha256").update(key).digest("hex"), "dummy-legacy-owner")
    .run();
  const legacy = await post("/items/mine", { key });
  const oldSession = cookie(legacy, "item_session");
  const linked = await callback(await post("/items/auth/login", {}, oldSession));
  assert.equal(linked.status, 303);
  assert.equal(
    await db
      .prepare("SELECT owner FROM google_identities WHERE subject=?")
      .bind("dummy-google-user")
      .first("owner"),
    "dummy-legacy-owner",
  );
  assert.equal(
    (
      await callback(await post("/items/auth/login", {}, oldSession), {
        sub: "another-google-user",
      })
    ).status,
    409,
  );
  const done = await callback(up);
  assert.equal(done.status, 303);
  const account = cookie(done, "item_session");
  const returned = new URL(done.headers.get("Location"));
  assert.equal(returned.origin + returned.pathname, redirect);
  assert.equal(returned.searchParams.get("state"), params.state);
  const exchange = {
    grant_type: "authorization_code",
    client_id: client,
    redirect_uri: redirect,
    resource,
    code_verifier: verifier,
    code: returned.searchParams.get("code"),
  };
  const token = (form) => post("/oauth/token", form);
  assert.ok((await token({ ...exchange, resource: "https://unknown.test" })).status >= 400);
  assert.ok((await token({ ...exchange, code_verifier: random() })).status >= 400);
  const issued = await token(exchange);
  assert.equal(issued.status, 200);
  const tokens = await issued.json();
  const owner = await db.prepare("SELECT owner FROM google_identities").first("owner");
  for (const [id, user] of [
    ["my-fixture", owner],
    ["other-fixture", "dummy-other"],
  ]) {
    await db
      .prepare("INSERT INTO items(id,owner,title,description,tags) VALUES (?,?,?,?,?)")
      .bind(id, user, id, id, JSON.stringify(["サンプル"]))
      .run();
  }
  const web = await fetch("/items/mine", { headers: { Cookie: account } });
  assert.match(await web.text(), /my-fixture/);
  const rpc = (bearer, method, params) =>
    fetch("/oauth/mcp", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + bearer,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  const listed = await rpc(tokens.access_token, "tools/list", {});
  assert.equal(listed.status, 200);
  const catalog = await listed.json();
  assert.deepEqual(
    catalog.result.tools.map((tool) => tool.name),
    ["list_items"],
  );
  const inventory = await (
    await rpc(tokens.access_token, "tools/call", { name: "list_items", arguments: {} })
  ).text();
  assert.match(inventory, /my-fixture/);
  assert.doesNotMatch(inventory, /other-fixture/);
  for (const name of ["remove_item", "respond_to_proposal"]) {
    const result = await (
      await rpc(tokens.access_token, "tools/call", { name, arguments: {} })
    ).json();
    assert.ok(result.error || result.result.isError);
  }
  const refresh = (form) =>
    token({ grant_type: "refresh_token", client_id: client, resource, ...form });
  const renewed = await refresh({ refresh_token: tokens.refresh_token });
  assert.equal(renewed.status, 200);
  const rotated = await renewed.json();
  assert.notEqual(rotated.refresh_token, tokens.refresh_token);
  const otherClient = (await (await register(redirect)).json()).client_id;
  const otherConsent = await authorize({ client_id: otherClient });
  const otherHandle = (await otherConsent.text()).match(/name="handle" value="([^"]+)"/)?.[1];
  const otherBrowser = otherConsent.headers.getSetCookie()[0].split(";")[0];
  const otherDone = await callback(
    await post("/items/auth/consent", { handle: otherHandle, decision: "approve" }, otherBrowser),
  );
  const otherIssued = await token({
    ...exchange,
    client_id: otherClient,
    code: new URL(otherDone.headers.get("Location")).searchParams.get("code"),
  });
  const otherTokens = await otherIssued.json();
  const stranger = await callback(await post("/items/auth/login", {}), { sub: "other-person" });
  await post("/items/auth/disconnect", { client }, cookie(stranger, "item_session"));
  assert.equal((await rpc(rotated.access_token, "tools/list", {})).status, 200);
  assert.equal((await post("/api/remove_item", {}, "")).status, 401);
  const legacyApi = await fetch("/api/remove_item", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + rotated.access_token,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(legacyApi.status, 401);
  await post("/items/auth/disconnect", { client }, account);
  assert.equal((await rpc(otherTokens.access_token, "tools/list", {})).status, 200);
  const secondRefresh = { client_id: otherClient, refresh_token: otherTokens.refresh_token };
  const refreshedAgain = await refresh(secondRefresh);
  assert.equal(refreshedAgain.status, 200);
  const latest = await refreshedAgain.json();
  // Expire the simulated issuer's records locally, without sleeping or changing a live store.
  const kv = await mf.getKVNamespace("OAUTH_KV");
  for (const row of (await kv.list({ prefix: "token:" })).keys) {
    const record = await kv.get(row.name, "json");
    await kv.put(row.name, JSON.stringify({ ...record, expiresAt: 1 }));
  }
  assert.equal((await rpc(latest.access_token, "tools/list", {})).status, 401);
  assert.ok((await refresh(secondRefresh)).status >= 400);
  assert.equal((await rpc(rotated.access_token, "tools/list", {})).status, 401);
  assert.ok((await refresh({ refresh_token: rotated.refresh_token })).status >= 400);
  assert.ok((await token(exchange)).status >= 400);
});
