import { describe, expect, it } from "vite-plus/test";

import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import app from "./index.ts";

const d1 = setupTestD1();
const { env, member } = setupMembers(d1);

describe("GET /health", () => {
  it("D1に接続できる時、200とokのステータスを返すこと", async () => {
    // Act
    const response = await app.request("/health", {}, env());

    // Assert
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("D1への問い合わせが失敗する時、503とerrorのステータスを返すこと", async () => {
    // Arrange
    const broken = {
      DB: { prepare: () => ({ run: () => Promise.reject(new Error("D1 is down")) }) },
    };

    // Act
    const response = await app.request("/health", {}, broken);

    // Assert
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "error" });
  });
});

describe("本人の情報を返す応答のキャッシュ", () => {
  it.each(["/api/list_items", "/api/unknown", "/mcp"])(
    "%s をつないだAIが呼んだ時、応答の保存を禁止すること",
    async (path) => {
      // Arrange
      const { token } = await member();
      const init = {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: "{}",
      };

      // Act
      const response = await app.request(origin + path, init, env());

      // Assert
      expect(response.status).not.toBe(401);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    },
  );
});

describe("ステートレスMCPの未対応メソッド", () => {
  it.each(["GET", "DELETE"])(
    "つないだAIが %s で呼んだ時、405と許可されたメソッドを返すこと",
    async (method) => {
      // Arrange
      const headers = { Authorization: "Bearer " + (await member()).token };

      // Act
      const response = await app.request(origin + "/mcp", { method, headers }, env());

      // Assert
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("POST");
    },
  );
});
