import { describe, expect, it } from "vite-plus/test";
import { createApi } from "./api.tsx";
import type { SendClip } from "./capture.ts";
import type { Http } from "@/shared/infrastructure/http.ts";

type Call = { path: string; method: string; body: unknown };

// An `Http` that answers every request the same way and remembers what was asked.
function respond(status: number, body?: unknown) {
  const calls: Array<Call> = [];
  const http: Http = (path, init) => {
    calls.push({
      path,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
    return Promise.resolve(
      body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
    );
  };
  return { api: createApi(http), calls };
}
function uploadingWith(status: number, body: unknown) {
  const send: SendClip = (_path, _clip, onProgress) => {
    onProgress(1);
    return Promise.resolve({ status, body });
  };
  return createApi(() => Promise.reject(new Error("unused")), send).capture;
}

const item = {
  id: "item-1",
  title: "文庫本",
  description: "表紙に傷",
  photo: null,
  video: null,
  tags: ["本"],
};
const clip = new Blob(["video"], { type: "video/mp4" });

describe("商品の取得", () => {
  it("検索語とページ位置を指定した時、その条件でWorkerに問い合わせ、応答の一覧が返ること", async () => {
    // Arrange
    const page = { items: [item], offset: 12, limit: 12, hasNext: false };
    const { api, calls } = respond(200, page);

    // Act
    const result = await api.items.catalog("本 棚", 12);

    // Assert
    expect(calls).toEqual([
      { path: "/items/api/catalog?q=%E6%9C%AC+%E6%A3%9A&offset=12", method: "GET", body: null },
    ]);
    expect(result).toEqual({ ok: true, value: page });
  });

  it.each([
    ["みんなの商品", (api: ReturnType<typeof respond>["api"]) => api.items.catalog("", 0)],
    ["自分の商品", (api: ReturnType<typeof respond>["api"]) => api.items.inventory()],
    ["レポート", (api: ReturnType<typeof respond>["api"]) => api.items.report()],
    ["交換相手の動画", (api: ReturnType<typeof respond>["api"]) => api.items.watch("item-1")],
  ])("セッションが切れた状態で%sを取得した時、未ログインとして返ること", async (_, read) => {
    // Arrange
    const { api } = respond(401);

    // Act
    const result = await read(api);

    // Assert
    expect(result).toEqual({ ok: false, error: "unauthorized" });
  });

  it("閲覧できない動画を開いた時、見つからないものとして返ること", async () => {
    // Arrange
    const { api } = respond(404);

    // Act
    const result = await api.items.watch("item-1");

    // Assert
    expect(result).toEqual({ ok: false, error: "not_found" });
  });

  it("まだ集計されていないレポートを取得した時、レポートなしとして返ること", async () => {
    // Arrange
    const { api } = respond(200, { report: null });

    // Act
    const result = await api.items.report();

    // Assert
    expect(result).toEqual({ ok: true, value: null });
  });

  it("Workerが障害を返した時、再試行できるよう例外になること", async () => {
    // Arrange
    const { api } = respond(500);

    // Act / Assert
    await expect(api.items.inventory()).rejects.toThrow("500");
  });

  it("契約と違う形の応答が返った時、画面に渡さず例外になること", async () => {
    // Arrange
    const { api } = respond(200, { items: [{ id: "item-1" }] });

    // Act / Assert
    await expect(api.items.inventory()).rejects.toThrow();
  });
});

describe("ログイン", () => {
  it("鍵を送信した時、鍵がJSONで一度だけWorkerに渡ること", async () => {
    // Arrange
    const { api, calls } = respond(204);

    // Act
    const result = await api.session.login("a".repeat(64));

    // Assert
    expect(result).toEqual({ ok: true, value: null });
    expect(calls).toEqual([
      { path: "/items/api/login", method: "POST", body: { key: "a".repeat(64) } },
    ]);
  });

  it("鍵が登録されていない時、拒否として返ること", async () => {
    // Arrange
    const { api } = respond(401);

    // Act
    const result = await api.session.login("a".repeat(64));

    // Assert
    expect(result).toEqual({ ok: false, error: "rejected" });
  });

  it.each([true, false])("セッションの有無が %s の時、そのまま返ること", async (signedIn) => {
    // Arrange
    const { api } = respond(200, { signedIn });

    // Act / Assert
    expect(await api.session.signedIn()).toBe(signedIn);
  });
});

describe("動画の送信", () => {
  it("Workerが動画を保存した時、成功として返り進み具合が伝わること", async () => {
    // Arrange
    const capture = uploadingWith(201, { status: "awaiting_analysis" });
    const progress: Array<number> = [];

    // Act
    const result = await capture.upload("token", clip, (sent) => progress.push(sent));

    // Assert
    expect(result).toEqual({ ok: true, value: null });
    expect(progress).toEqual([1]);
  });

  it.each(["uploaded", "unavailable"] as const)(
    "リンクが %s の時、そのリンクでは送れない理由として返ること",
    async (state) => {
      // Arrange
      const capture = uploadingWith(410, { state });

      // Act
      const result = await capture.upload("token", clip, () => {});

      // Assert
      expect(result).toEqual({ ok: false, error: { reason: state } });
    },
  );

  it("動画の形式が受け付けられなかった時、Workerの説明付きで返ること", async () => {
    // Arrange
    const capture = uploadingWith(415, { error: "MP4・MOV・WebMの動画を選んでください。" });

    // Act
    const result = await capture.upload("token", clip, () => {});

    // Assert
    expect(result).toEqual({
      ok: false,
      error: { reason: "rejected", message: "MP4・MOV・WebMの動画を選んでください。" },
    });
  });

  it("説明のない失敗が返った時、説明なしの拒否として返ること", async () => {
    // Arrange
    const capture = uploadingWith(502, null);

    // Act
    const result = await capture.upload("token", clip, () => {});

    // Assert
    expect(result).toEqual({ ok: false, error: { reason: "rejected", message: null } });
  });
});
