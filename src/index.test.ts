import { describe, expect, it } from "vite-plus/test";

import { setupTestD1 } from "../tests/d1.ts";
import app from "./index.ts";

const d1 = setupTestD1();

describe("GET /health", () => {
  it("D1に接続できればokを返す", async () => {
    const response = await app.request("/health", {}, { DB: d1.db });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });
});
