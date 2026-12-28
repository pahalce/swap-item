import { array, literal, nonEmpty, object, parse, pipe, string } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { origin } from "../tests/google.ts";
import { book, rejected, setupMcp } from "../tests/mcp.ts";
import { mcpRequest } from "../tests/oauth.ts";
import app from "../tests/app.ts";

const { d1, rpc, call, publish, list, register, like, match, vote } = setupMcp();

describe("交換基盤", () => {
  it.each([
    {
      condition: "無効なトークンで",
      headers: { Authorization: "Bearer unknown" },
      reason: "接続の期限が切れたか、解除されています",
    },
    { condition: "トークンなしで", headers: {}, reason: "まだ接続されていません" },
  ])(
    "$condition MCPを呼んだ時、理由とつなぎ方、ガイドのURLをJSON-RPCのエラーで返すこと",
    async ({ headers, reason }) => {
      const res = await app.request(
        origin + "/mcp",
        { method: "POST", headers, body: "{}" },
        { DB: d1.db },
      );

      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({
        jsonrpc: "2.0",
        id: null,
        error: {
          message: expect.stringMatching(new RegExp(`^${reason}。.*${origin}/mcp`, "u")),
          data: { guide: origin + "/guide" },
        },
      });
    },
  );

  it("無効なトークンでMCPを呼んだ時、トークンが無効なことを機械が読める形で返すこと", async () => {
    const res = await mcpRequest({ DB: d1.db }, "unknown", "tools/list", {});

    expect(res.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
  });

  it("存在しないツールを呼んだ時、見つからないことをJSON-RPCのエラーで返すこと", async () => {
    const res = await rpc("a", "tools/call", { name: "unknown", arguments: {} });

    expect(await res.json()).toMatchObject({
      error: { code: -32_602, message: expect.stringContaining("unknown") },
    });
  });

  it("別の利用者が品物や提案のIDを指定した時、閲覧も変更もできないこと", async () => {
    const itemId = await list("a", "本");
    const id = await match("a", itemId, "b", await list("b", "時計"));

    const edit = await call("c", "set_visibility", { itemId, searchable: false });
    const decision = await vote("c", id);

    expect(edit).toEqual(rejected("見つかりません"));
    expect(decision).toEqual(rejected("返事ができるマッチが見つかりません"));
    expect(await call("c", "list_items")).toEqual([]);
    expect(await call("c", "list_proposals")).toEqual([]);
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "pending" }]);
  });

  it("MCPのツールを取得した時、18操作すべてを説明と入力の形つきで利用できること", async () => {
    const names = [
      "search_items",
      "browse_items",
      "find_exchange_candidates",
      "register_interest",
      "remove_interest",
      "list_interests",
      "register_item",
      "list_items",
      "set_visibility",
      "set_preference",
      "remove_item",
      "prepare_item",
      "get_capture_video",
      "review_item",
      "prepare_matching_updates",
      "matching_report",
      "list_proposals",
      "respond_to_proposal",
    ];

    const res = await rpc("a", "tools/list", {});

    const tool = object({
      name: string(),
      description: pipe(string(), nonEmpty()),
      inputSchema: object({ type: literal("object"), additionalProperties: literal(false) }),
    });
    const { result } = parse(object({ result: object({ tools: array(tool) }) }), await res.json());
    expect(result.tools.map(({ name }) => name).sort()).toEqual([...names].sort());
  });

  it("マッチに返事するツールを取得した時、必須の項目と選べる返事がJSON Schemaで分かること", async () => {
    const res = await rpc("a", "tools/list", {});

    expect(await res.json()).toMatchObject({
      result: {
        tools: expect.arrayContaining([
          expect.objectContaining({
            name: "respond_to_proposal",
            inputSchema: expect.objectContaining({
              properties: {
                proposalId: { type: "string", pattern: "^[a-f0-9]{64}$" },
                decision: { type: "string", enum: ["approve", "decline"] },
              },
              required: ["proposalId", "decision"],
            }),
          }),
        ]),
      },
    });
  });

  it.each([
    { field: "photo", input: { photo: "https://example.org/book.jpg", tags: ["本"] } },
    { field: "videoAnalysis.description", input: { videoAnalysis: { ...book, description: "" } } },
    { field: "videoAnalysis.tags", input: { videoAnalysis: { ...book, tags: [] } } },
    { field: "preference", input: { videoAnalysis: book, preference: " " } },
    { field: "video", input: { videoAnalysis: book, video: "data:video/mp4;base64,AAAA" } },
    { field: "owner", input: { videoAnalysis: book, owner: "b" } },
  ])(
    "登録内容の $field が不正な時、項目名を含む入力形式のエラーを日本語で返すこと",
    async ({ field, input }) => {
      const captureId = "a".repeat(64);

      const result = await call("a", "review_item", { captureId, ...input });

      expect(result).toEqual({
        rejected: expect.stringMatching(
          new RegExp(`^"入力形式を確認してください。.*${field}: `, "u"),
        ),
      });
    },
  );

  it("希望の有無を示さずに登録案を出した時、足りない項目名を日本語で返すこと", async () => {
    const result = await call("a", "review_item", {
      captureId: "a".repeat(64),
      videoAnalysis: book,
    });

    expect(result).toEqual(rejected("入力形式を確認してください。preference: "));
  });

  it("引数を付けずに品の削除を頼んだ時、足りない項目名を日本語で返すこと", async () => {
    const result = await call("a", "remove_item");

    expect(result).toEqual(rejected("入力形式を確認してください。itemId: "));
  });

  it("自分の品のIDに余分な項目を付けて削除を頼んだ時、断って品を残すこと", async () => {
    const itemId = await list("a", "本");

    const result = await call("a", "remove_item", { itemId, owner: "a" });

    expect(result).toEqual(rejected("入力形式を確認してください。owner: "));
    expect(await call("a", "list_items")).toMatchObject([{ id: itemId }]);
  });
});

describe("MCPのツールの想定外の失敗", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("DBの障害でツールが失敗した時、原因をログに残し、AIにはSQLを見せず再試行を案内すること", async () => {
    await call("a", "list_items");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await d1.db.prepare("ALTER TABLE items RENAME TO broken_items").run();

    const result = await call("a", "list_items");

    expect(result).toEqual({
      rejected: JSON.stringify("処理できませんでした。少し待ってからもう一度お試しください。"),
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("list_items"),
      expect.any(Error),
    );
  });
});

describe("自由探索と、自分の品をほしい人", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it.each([
    {
      input: { videoAnalysis: book },
      expected: { status: "private", nextActions: [{ action: "set_visibility" }] },
      found: false,
    },
    {
      input: { videoAnalysis: book, searchable: true },
      expected: { status: "listed", nextActions: [] },
      found: true,
    },
  ])(
    "登録時の公開指定に応じて、登録結果に公開状態と次の手順が含まれ他人の一覧に反映されること（$expected.status）",
    async ({ input, expected, found }) => {
      const user = "a";

      const registered = await publish(user, input);
      const browsed = await call("b", "browse_items");

      expect(registered).toMatchObject({ description: "文庫本", tags: ["本"], ...expected });
      expect(await call(user, "list_items")).toMatchObject([expected]);
      expect(browsed).toMatchObject({ items: found ? [{ description: "文庫本" }] : [] });
    },
  );

  it("検索語なしで一覧した時、他人の公開中の品を新着順に返し、閲覧済みの品を除外して続きを取得できること", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1000 });
    const older = await list("b", "双眼鏡");
    vi.setSystemTime(2000);
    const newer = await list("c", "フィルムカメラ");
    vi.useRealTimers();
    await list("a", "文庫本");
    await register("d", { description: "非公開のケトル", tags: ["ケトル"] });

    const first = await call("a", "browse_items", { limit: 1 });
    const second = await call("a", "browse_items", { limit: 1, excludeItemIds: [newer] });
    const random = await call("a", "browse_items", { sort: "random" });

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

  it("自分の品をほしい人がいる時、その人の公開中の品のうち、まだ決めていない品だけを返すこと", async () => {
    const itemId = await list("a", "文庫本");
    const [watch, camera, bag] = [
      await list("b", "時計"),
      await list("c", "カメラ"),
      await list("d", "鞄"),
    ];
    await list("e", "靴");
    await like("b", watch, itemId);
    await like("c", camera, itemId);
    await like("d", bag, itemId);
    await like("a", itemId, camera);
    await call("d", "set_visibility", { itemId: bag, searchable: false });

    const result = await call("a", "find_exchange_candidates", { itemId });

    expect(result).toEqual({
      candidates: [{ id: watch, title: "時計", description: "時計", tags: ["時計"] }],
      hasMore: false,
    });
  });

  it("他人の品を指定した時、だれがほしいかを返さないこと", async () => {
    const itemId = await list("b", "時計");

    const result = await call("a", "find_exchange_candidates", { itemId });

    expect(result).toEqual(rejected("見つかりません"));
  });

  it.each([
    { condition: "ほしい人がまだいない", prepare: async () => ({}) },
    {
      condition: "ほしい人の品をすべて除外した",
      prepare: async (itemId: string, watch: string) => {
        await like("b", watch, itemId);
        return { excludeItemIds: [watch] };
      },
    },
    {
      condition: "ほしい人とすでにマッチしている",
      prepare: async (itemId: string, watch: string) => {
        await match("a", itemId, "b", watch);
        return {};
      },
    },
    {
      condition: "ほしい人に「交換しない」と返事をした",
      prepare: async (itemId: string, watch: string) => {
        await vote("a", await match("a", itemId, "b", watch), "decline");
        return {};
      },
    },
  ])(
    "交換の候補が0件の時、ほしい人がいないと決めつけずに、次の手順を案内すること（$condition）",
    async ({ prepare }) => {
      const itemId = await list("a", "文庫本");
      const input = await prepare(itemId, await list("b", "時計"));

      const result = await call("a", "find_exchange_candidates", { itemId, ...input });

      expect(result).toEqual({
        candidates: [],
        hasMore: false,
        hint: expect.stringMatching(
          /「ほしい人がいない」とは伝えないでください.*register_interest/u,
        ),
      });
    },
  );

  it("非公開の品をほしい人を探した時、先に公開するよう案内すること", async () => {
    const itemId = await register("a", { description: "文庫本", tags: ["文庫本"] });

    const result = await call("a", "find_exchange_candidates", { itemId });

    expect(result).toEqual(rejected("set_visibility"));
  });

  it("上限を超える引数を指定した時、項目名を含むエラーを返すこと", async () => {
    const body = { keywords: ["本"], limit: 50 };

    const result = await call("a", "search_items", body);

    expect(result).toEqual(rejected("入力形式を確認してください。limit: "));
  });
});

it("定期報告を準備した時、指定時刻と読み取り専用の依頼内容を返しクライアントでの予約前と分かること", async () => {
  const schedule = "毎朝9時、日本時間";

  const result = await call("a", "prepare_matching_updates", { schedule });

  expect(result).toMatchObject({
    scheduled: false,
    task: {
      schedule,
      prompt: expect.stringMatching(
        /matching_report.*登録・変更、「ほしい」への追加、マッチへの返事はしない/su,
      ),
    },
  });
});
