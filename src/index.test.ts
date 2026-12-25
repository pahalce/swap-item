import { describe, expect, it } from "vite-plus/test";

import { setupTestD1 } from "../tests/d1.ts";
import app from "./index.ts";

const d1 = setupTestD1();

describe("GET /health", () => {
  it("D1に接続できる時、200とokのステータスを返すこと", async () => {
    // Arrange
    const env = { DB: d1.db };

    // Act
    const response = await app.request("/health", {}, env);

    // Assert
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("D1への問い合わせが失敗する時、503とerrorのステータスを返すこと", async () => {
    // Arrange
    const env = { DB: { prepare: () => ({ run: () => Promise.reject(new Error("D1 is down")) }) } };

    // Act
    const response = await app.request("/health", {}, env);

    // Assert
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "error" });
  });
});

describe("ステートレスMCPの未対応メソッド", () => {
  it.each(["GET", "DELETE"])(
    "%s でアクセスした時、405と許可されたメソッドを返すこと",
    async (method) => {
      // Arrange
      const paths = ["/mcp", "/mcp/" + "a".repeat(64)];

      // Act
      const responses = await Promise.all(paths.map((path) => app.request(path, { method })));

      // Assert
      for (const response of responses) {
        expect(response.status).toBe(405);
        expect(response.headers.get("Allow")).toBe("POST");
      }
    },
  );
});
