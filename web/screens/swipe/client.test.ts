import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { swipeClient } from "./client.ts";

const choice = { itemId: "本", targetId: "時計", decision: "like" } as const;

function serverAnswers(answer: () => Promise<Response>) {
  const fetch = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(answer);
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("送れなかった理由", () => {
  it.each([
    [401, "signed_out"],
    [404, "no_offer"],
    [409, "unavailable"],
    [400, "unavailable"],
    [500, "offline"],
    [503, "offline"],
  ])("サーバーが%iを返した時、%sと分かること", async (status, failure) => {
    serverAnswers(async () => new Response(null, { status }));

    await expect(swipeClient.decide(choice)).rejects.toMatchObject({ failure });
  });

  it("サーバーに届かなかった時、offlineと分かること", async () => {
    serverAnswers(() => Promise.reject(new TypeError("Failed to fetch")));

    await expect(swipeClient.decide(choice)).rejects.toMatchObject({ failure: "offline" });
  });
});

it("選択を送る時、ページを離れても届くように送り、できたマッチを返すこと", async () => {
  const fetch = serverAnswers(async () => Response.json({ match: { proposalId: "マッチ" } }));

  const match = await swipeClient.decide(choice);

  expect(match).toEqual({ proposalId: "マッチ" });
  expect(fetch).toHaveBeenCalledWith(
    "/items/swipe/decisions",
    expect.objectContaining({ method: "POST", keepalive: true, body: JSON.stringify(choice) }),
  );
});
