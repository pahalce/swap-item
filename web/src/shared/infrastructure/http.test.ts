import { describe, expect, it } from "vite-plus/test";
import { watchUnauthorized } from "./http.ts";

describe("セッション切れの検知", () => {
  it.each([
    [401, 1],
    [200, 0],
    [404, 0],
  ])("応答が %i の時、通知が %i 回行われ応答はそのまま返ること", async (status, times) => {
    // Arrange
    let notified = 0;
    const http = watchUnauthorized(
      () => Promise.resolve(new Response(null, { status })),
      () => notified++,
    );

    // Act
    const response = await http("/items/api/mine");

    // Assert
    expect(notified).toBe(times);
    expect(response.status).toBe(status);
  });
});
