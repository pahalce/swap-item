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
});
