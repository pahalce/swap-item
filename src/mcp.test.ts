import { array, object, parse, record, string, unknown } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { origin } from "../tests/google.ts";
import { book, rejected, setupMcp } from "../tests/mcp.ts";
import { services } from "./composition.ts";
import app from "./index.ts";

const { d1, rpc, call, message, publish, list, register, proposal, vote } = setupMcp();

describe("交換基盤", () => {
  it("無効なトークンでMCPを呼んだ時、つなぎ直しが要る理由と手順をJSON-RPCのエラーで返すこと", async () => {
    // Act
    const res = await app.request(
      origin + "/mcp",
      { method: "POST", headers: { Authorization: "Bearer unknown" }, body: "{}" },
      { DB: d1.db },
    );

    // Assert
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
    expect(await res.json()).toMatchObject({
      jsonrpc: "2.0",
      id: null,
      error: {
        message: expect.stringContaining("接続の期限が切れたか、解除されています"),
        data: { guide: origin + "/guide" },
      },
    });
  });

  it("HTTP APIをトークンなしで呼んだ時、つなぎ方とガイドのURLを返すこと", async () => {
    // Act
    const res = await app.request(
      origin + "/api/list_items",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      { DB: d1.db },
    );

    // Assert
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: expect.stringContaining(origin + "/mcp"),
      guide: origin + "/guide",
    });
  });

  it("別の利用者が品物や提案のIDを指定した時、閲覧も変更もできないこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");

    // Act
    const edit = await call("c", "set_conditions", { itemId, alternatives: [["靴"]] });
    const decision = await vote("c", id);

    // Assert
    expect(edit).toEqual(rejected("見つかりません"));
    expect(decision).toEqual(rejected("回答できる提案がありません"));
    expect(await call("c", "list_items")).toEqual([]);
    expect(await call("c", "list_proposals")).toEqual([]);
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "pending" }]);
  });

  it("MCPのツールを取得した時、HTTP APIと同じ18操作を利用できること", async () => {
    // Arrange
    const names = [
      "search_items",
      "browse_items",
      "find_exchange_candidates",
      "simulate_matching",
      "register_interest",
      "remove_interest",
      "list_interests",
      "register_item",
      "list_items",
      "set_conditions",
      "remove_item",
      "prepare_item",
      "get_capture_video",
      "review_item",
      "prepare_matching_updates",
      "matching_report",
      "list_proposals",
      "respond_to_proposal",
    ];

    // Act
    const res = await rpc("a", "tools/list", {});
    const spec = await app.request("/openapi.json");

    // Assert
    const { result } = parse(
      object({ result: object({ tools: array(object({ name: string() })) }) }),
      await res.json(),
    );
    expect(result.tools.map((tool) => tool.name).sort()).toEqual([...names].sort());
    const paths = parse(object({ paths: record(string(), unknown()) }), await spec.json()).paths;
    expect(Object.keys(paths).sort()).toEqual(names.map((name) => "/api/" + name).sort());
  });

  it.each([
    { field: "photo", input: { photo: "https://example.org/book.jpg", tags: ["本"] } },
    { field: "videoAnalysis.title", input: { videoAnalysis: { ...book, title: " " } } },
    { field: "videoAnalysis.description", input: { videoAnalysis: { ...book, description: "" } } },
    { field: "videoAnalysis.tags", input: { videoAnalysis: { ...book, tags: [] } } },
    { field: "video", input: { videoAnalysis: book, video: "data:video/mp4;base64,AAAA" } },
    { field: "owner", input: { videoAnalysis: book, owner: "b" } },
  ])(
    "登録内容の $field が不正な時、項目名を含む入力形式のエラーを返すこと",
    async ({ field, input }) => {
      // Arrange
      const captureId = "a".repeat(64);

      // Act
      const result = await message("review_item", { captureId, ...input });

      // Assert
      expect(result).toEqual({
        status: 400,
        message: expect.stringMatching(
          new RegExp(`^入力形式を確認してください。.*${field}: `, "u"),
        ),
      });
    },
  );
});

describe("自由探索と交換可能性", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it.each([
    {
      input: { videoAnalysis: book },
      expected: { status: "draft", searchable: false, nextActions: [{ action: "set_conditions" }] },
      found: false,
    },
    {
      input: {
        videoAnalysis: book,
        alternatives: [["時計"]],
        searchable: false,
      },
      expected: { status: "private", searchable: false, nextActions: [{ action: "publish" }] },
      found: false,
    },
    {
      input: { videoAnalysis: book, alternatives: [["時計"]], searchable: true },
      expected: { status: "listed", searchable: true, nextActions: [] },
      found: true,
    },
  ])(
    "登録時の条件と公開指定に応じて、登録結果に公開状態と次の手順が含まれ他人の一覧に反映されること（$expected.status）",
    async ({ input, expected, found }) => {
      // Arrange
      const user = "a";

      // Act
      const registered = await publish(user, input);
      const browsed = await call("b", "browse_items");

      // Assert
      expect(registered).toMatchObject({ description: "文庫本", tags: ["本"], ...expected });
      expect(await call(user, "list_items")).toMatchObject([expected]);
      expect(browsed).toMatchObject({ items: found ? [{ description: "文庫本" }] : [] });
    },
  );

  it("検索語なしで一覧した時、他人の公開中の品を新着順に返し、閲覧済みの品を除外して続きを取得できること", async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ["Date"], now: 1000 });
    const older = await list("b", "双眼鏡", "本");
    vi.setSystemTime(2000);
    const newer = await list("c", "フィルムカメラ", "本");
    vi.useRealTimers();
    await list("a", "文庫本", "時計");
    await register("d", { description: "非公開のケトル", tags: ["ケトル"] });

    // Act
    const first = await call("a", "browse_items", { limit: 1 });
    const second = await call("a", "browse_items", { limit: 1, excludeItemIds: [newer] });
    const random = await call("a", "browse_items", { sort: "random" });

    // Assert
    expect(first).toEqual({
      items: [
        {
          id: newer,
          title: "フィルムカメラ",
          description: "フィルムカメラ",
          tags: ["フィルムカメラ"],
        },
      ],
      hasMore: true,
    });
    expect(second).toMatchObject({ items: [{ id: older }], hasMore: false });
    expect(random).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ id: older }),
        expect.objectContaining({ id: newer }),
      ]),
    });
  });

  it("仮条件を試す時、保存せずに直接交換と循環交換の公開品の増減を返すこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await list("c", "靴", "時計");
    const input = { itemId, alternatives: [[" 靴 "]] };
    const before = await call("a", "list_items");

    // Act
    const all = await call("a", "simulate_matching", input);
    const direct = await call("a", "simulate_matching", { ...input, includeMultiParty: false });
    const other = await call("b", "simulate_matching", input);
    const after = await call("a", "list_items");

    // Assert
    expect(all).toEqual({ current: 1, simulated: 1, added: 1, removed: 1 });
    expect(direct).toEqual({ current: 1, simulated: 0, added: 0, removed: 1 });
    expect(other).toEqual(rejected("見つかりません"));
    expect(after).toEqual(before);
  });

  it("個別に追加した希望がある品で仮条件を試す時、その希望を維持して件数を返すこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    const targetId = await list("b", "帽子", "本");
    await list("c", "靴", "本");
    await call("a", "register_interest", { itemId, targetId });

    // Act
    const result = await call("a", "simulate_matching", { itemId, alternatives: [["靴"]] });

    // Assert
    expect(result).toEqual({ current: 1, simulated: 2, added: 1, removed: 0 });
  });

  it("本人の品を指定した時、交換が成立し得る公開品だけを人数と希望への適合で区別して返すこと", async () => {
    // Arrange
    const itemId = await list("a", "文庫本", "時計");
    const watch = await list("b", "時計", "文庫本");
    const camera = await list("c", "カメラ", "文庫本");
    const shoes = await list("d", "靴", "時計");
    await list("b", "ペン", "鉛筆");

    // Act
    const all = await call("a", "find_exchange_candidates", { itemId });
    const direct = await call("a", "find_exchange_candidates", {
      itemId,
      includeMultiParty: false,
    });

    // Assert
    expect(all).toEqual({
      item: { id: itemId, status: "listed", nextActions: [] },
      candidates: [
        {
          id: watch,
          title: "時計",
          description: "時計",
          tags: ["時計"],
          match: {
            type: "direct",
            participants: 2,
            wantsYourItem: true,
            matchesYourConditions: true,
            reason: expect.any(String),
          },
        },
        {
          id: camera,
          title: "カメラ",
          description: "カメラ",
          tags: ["カメラ"],
          match: expect.objectContaining({ participants: 2, matchesYourConditions: false }),
        },
        {
          id: shoes,
          title: "靴",
          description: "靴",
          tags: ["靴"],
          match: expect.objectContaining({
            type: "multi_party",
            participants: 3,
            wantsYourItem: false,
          }),
        },
      ],
      hasMore: false,
    });
    expect(direct).toMatchObject({ candidates: [{ id: watch }, { id: camera }] });
  });

  it("相手の品が検索非公開の時、交換相手の候補には返さず循環の途中には使うこと", async () => {
    // Arrange
    const itemId = await register("a", { description: "文庫本", tags: ["文庫本"] });
    await register("b", {
      description: "時計",
      tags: ["時計"],
      alternatives: [["文庫本"]],
      searchable: false,
    });
    const shoes = await list("c", "靴", "時計");

    // Act
    const result = await call("a", "find_exchange_candidates", { itemId });
    const simulation = await call("a", "simulate_matching", {
      itemId,
      alternatives: [["時計"], ["靴"]],
    });

    // Assert
    expect(simulation).toEqual({ current: 0, simulated: 1, added: 1, removed: 0 });
    expect(result).toMatchObject({
      item: { status: "draft", nextActions: [{ action: "set_conditions" }] },
      candidates: [{ id: shoes, match: { participants: 3, matchesYourConditions: false } }],
    });
  });

  it("他人の品を指定した時、交換可能性を返さないこと", async () => {
    // Arrange
    const itemId = await list("b", "時計", "文庫本");

    // Act
    const result = await call("a", "find_exchange_candidates", { itemId });

    // Assert
    expect(result).toEqual(rejected("見つかりません"));
  });

  it("条件のない下書きで候補を探した時、先に条件を設定するよう案内すること", async () => {
    // Arrange
    const itemId = await register("a", { description: "文庫本", tags: ["文庫本"] });
    await list("b", "時計", "文庫本");

    // Act
    const found = await call("a", "find_exchange_candidates", { itemId });
    const empty = await call("b", "find_exchange_candidates", {
      itemId: await register("b", { description: "靴", tags: ["靴"] }),
    });

    // Assert
    const guidance = expect.stringMatching(/set_conditions.*register_interest/u);
    expect(found).toMatchObject({ candidates: [{ match: { reason: guidance } }] });
    expect(empty).toMatchObject({ candidates: [], hint: guidance });
  });

  it("上限を超える引数を指定した時、項目名を含むエラーを返すこと", async () => {
    // Arrange
    const body = { keywords: ["本"], limit: 50 };

    // Act
    const result = await message("search_items", body);

    // Assert
    expect(result).toEqual({ status: 400, message: expect.stringContaining("limit") });
  });
});

it("定期報告を準備した時、指定時刻と読み取り専用の依頼内容を返しクライアントでの予約前と分かること", async () => {
  // Arrange
  const schedule = "毎朝9時、日本時間";

  // Act
  const result = await call("a", "prepare_matching_updates", { schedule });

  // Assert
  expect(result).toMatchObject({
    scheduled: false,
    task: { schedule, prompt: expect.stringContaining("matching_report") },
  });
});
