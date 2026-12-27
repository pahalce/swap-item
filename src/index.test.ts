import { describe, expect, it } from "vite-plus/test";

import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import { mcpRequest } from "../tests/oauth.ts";
import app from "../tests/app.ts";

const d1 = setupTestD1();
const { env, member } = setupMembers(d1);

describe("GET /health", () => {
  it("D1に接続できる時、200とokのステータスを返すこと", async () => {
    const response = await app.request("/health", {}, env());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("D1への問い合わせが失敗する時、503とerrorのステータスを返すこと", async () => {
    const broken = {
      DB: { prepare: () => ({ run: () => Promise.reject(new Error("D1 is down")) }) },
    };

    const response = await app.request("/health", {}, broken);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "error" });
  });
});

describe("本人の情報を返す応答のキャッシュ", () => {
  it.each([
    { condition: "操作", params: { name: "list_items", arguments: {} } },
    { condition: "存在しない操作", params: { name: "unknown", arguments: {} } },
    { condition: "入力の誤った操作", params: { name: "remove_item", arguments: {} } },
  ])("つないだAIが $condition を呼んだ時、応答の保存を禁止すること", async ({ params }) => {
    const { token } = await member();

    const response = await mcpRequest(env(), token, "tools/call", params);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("ステートレスMCPの未対応メソッド", () => {
  it.each(["GET", "DELETE"])(
    "つないだAIが %s で呼んだ時、405と許可されたメソッドを返すこと",
    async (method) => {
      const headers = { Authorization: "Bearer " + (await member()).token };

      const response = await app.request(origin + "/mcp", { method, headers }, env());

      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("POST");
    },
  );
});
