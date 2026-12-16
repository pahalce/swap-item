import { api, finishVideo, postVideo } from "../tests/video.ts";
import { describe, it, expect, beforeEach, afterEach, vi } from "vite-plus/test";
import {
  array,
  boolean,
  object,
  optional,
  parse,
  record,
  safeParse,
  string,
  tuple,
  unknown,
} from "valibot";

import { setupTestD1 } from "../tests/d1.ts";
import app from "./index.ts";
import { services } from "./composition.ts";

const d1 = setupTestD1();
beforeEach(async () => {
  for (const user of ["a", "b", "c", "d"]) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(user.repeat(64)));
    await d1.db
      .prepare("INSERT INTO invitations VALUES (?,?)")
      .bind(new Uint8Array(hash).toHex(), user)
      .run();
  }
});

function rpc(user: string, method: string, params: unknown) {
  return app.request(
    "/mcp",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + user.repeat(64),
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    },
    { DB: d1.db },
  );
}
async function call(user: string, name: string, args: unknown = {}) {
  const res = await rpc(user, "tools/call", { name, arguments: args });
  const data = await res.json();
  const result = safeParse(
    object({
      result: object({
        content: tuple([object({ text: string() })]),
        isError: optional(boolean()),
      }),
    }),
    data,
  );
  if (!result.success) {
    throw new Error(JSON.stringify(data));
  }
  if (result.output.result.isError) {
    return "error";
  }
  return JSON.parse(result.output.result.content[0].text) as unknown;
}
async function publish(user: string, input: object) {
  const { captureId, captureUrl } = parse(
    object({ captureId: string(), captureUrl: string() }),
    await call(user, "prepare_item"),
  );
  await postVideo({ DB: d1.db, PHOTOS: d1.photos }, captureUrl);
  const { videoUrl } = parse(
    object({ videoUrl: string() }),
    await call(user, "get_capture_video", { captureId }),
  );
  await (await app.request(videoUrl, {}, { DB: d1.db, PHOTOS: d1.photos })).arrayBuffer();
  const review = await call(user, "review_item", { captureId, ...input });
  if (review === "error") {
    return review;
  }
  const { confirmationId } = parse(object({ confirmationId: string() }), review);
  return call(user, "register_item", { captureId, confirmationId, confirmed: true });
}

async function list(user: string, description: string, want: string) {
  const { id } = parse(
    object({ id: string() }),
    await publish(user, {
      videoAnalysis: { title: description, description, tags: [description] },
    }),
  );
  await call(user, "set_conditions", { itemId: id, alternatives: [[want]] });
  return id;
}
const book = { title: "本", description: "文庫本", tags: ["本"] };
async function register(
  user: string,
  input: {
    description: string;
    tags: Array<string>;
    alternatives?: Array<Array<string>>;
    searchable?: boolean;
  },
) {
  const { description, tags, ...terms } = input;
  return parse(
    object({ id: string() }),
    await publish(user, {
      videoAnalysis: { title: description, description, tags },
      ...terms,
    }),
  ).id;
}
async function proposal(user: string) {
  return parse(array(object({ id: string() })), await call(user, "list_proposals"))[0]?.id;
}
function vote(user: string, proposalId: string | undefined, decision = "approve") {
  return call(user, "respond_to_proposal", { proposalId, decision });
}

describe("交換基盤", () => {
  it("未招待の利用者が接続した時、認証を拒否し鍵が無効な理由と手順をJSON-RPCのエラーで返すこと", async () => {
    // Arrange
    const user = "e";

    // Act
    const res = await rpc(user, "tools/list", {});

    // Assert
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
    expect(await res.json()).toMatchObject({
      jsonrpc: "2.0",
      id: null,
      error: {
        message: expect.stringContaining("鍵が無効です"),
        data: { guide: expect.stringMatching(/\/guide$/u) },
      },
    });
  });

  it("HTTP APIを鍵なしで呼んだ時、鍵が未指定である理由とガイドのURLを返すこと", async () => {
    // Act
    const res = await app.request(
      "/api/list_items",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      { DB: d1.db },
    );

    // Assert
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toBe('Bearer realm="swap-item"');
    expect(await res.json()).toEqual({
      error: expect.stringContaining("鍵が指定されていません"),
      guide: expect.stringMatching(/\/guide$/u),
    });
  });
  it("3人の希望が循環する時、各自に理由付きで提案し最後の承認で成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "靴");
    await list("c", "靴", "本");

    // Act
    await services(d1.db).findExchanges();
    await services(d1.db).findExchanges();
    const info = await call("a", "list_proposals");
    const id = await proposal("b");
    const first = await vote("a", id);
    const second = await vote("b", id);
    const last = await vote("c", id);

    // Assert
    expect(info).toMatchObject([
      {
        id,
        size: 3,
        give: { description: "本" },
        receive: { description: "時計", videoUrl: expect.stringContaining("/items/watch/") },
        reason: expect.stringContaining("時計"),
      },
    ]);
    expect(first).toEqual({ status: "pending" });
    expect(second).toEqual({ status: "pending" });
    expect(last).toEqual({ status: "accepted" });
    expect(await call("a", "list_items")).toMatchObject([{ exchanged: true }]);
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
    expect(edit).toBe("error");
    expect(decision).toBe("error");
    expect(await call("c", "list_items")).toEqual([]);
    expect(await call("c", "list_proposals")).toEqual([]);
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "pending" }]);
  });

  it("直接交換を一人が辞退した時、回答を上書きできず再探索でも同じ提案が届かないこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");
    await vote("a", id);

    // Act
    const change = await vote("a", id, "decline");
    const decline = await vote("b", id, "decline");
    await services(d1.db).findExchanges();

    // Assert
    expect(change).toBe("error");
    expect(decline).toEqual({ status: "declined" });
    expect(await call("b", "list_proposals")).toMatchObject([
      { status: "declined", decision: "decline" },
    ]);
    expect(await call("a", "list_items")).toMatchObject([{ exchanged: false }]);
  });

  it("同じ提案に全員が同時に承認した時、回答を失わずに成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "靴");
    await list("c", "靴", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");

    // Act
    const results = await Promise.all(["a", "b", "c"].map((user) => vote(user, id)));

    // Assert
    expect(results).not.toContain("error");
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "accepted" }]);
  });

  it("同じ品の複数の提案に同時に最終承認が届いた時、一件だけ成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    await list("c", "時計", "本");
    await services(d1.db).findExchanges();
    const b = await proposal("b");
    const c = await proposal("c");
    await vote("a", b);
    await vote("a", c);

    // Act
    const results = await Promise.all([vote("b", b), vote("c", c)]);

    // Assert
    expect(results).toContainEqual({ status: "accepted" });
    expect(results).toContain("error");
    expect(await call("a", "list_proposals")).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: "cancelled" })]),
    );
  });

  it("希望条件を変更した時、以前の提案が無効になり新しい条件だけで照合すること", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");
    await vote("b", id);

    // Act
    await call("a", "set_conditions", { itemId, alternatives: [["時計", "美品"], ["靴"]] });
    await services(d1.db).findExchanges();

    // Assert
    expect(await vote("a", id)).toBe("error");
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "cancelled" }]);
  });

  it("動画から抽出した品が希望の第二候補に一致する時、正規化したタグで照合されること", async () => {
    // Arrange
    const { id } = parse(
      object({ id: string() }),
      await publish("a", {
        videoAnalysis: { title: "CD", description: "ケース付き", tags: ["ＣＤ", "美品"] },
      }),
    );
    await call("a", "set_conditions", { itemId: id, alternatives: [["本"]] });
    const itemId = await list("b", "本", "時計");

    // Act
    await call("b", "set_conditions", { itemId, alternatives: [["時計"], ["cd", "美品"]] });
    await services(d1.db).findExchanges();

    // Assert
    expect(await call("b", "list_proposals")).toMatchObject([
      { size: 2, receive: { title: "CD", photo: null } },
    ]);
  });

  it("同じ所有者が二度参加する循環しかない時、提案しないこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "靴");
    await list("a", "靴", "本");

    // Act
    await services(d1.db).findExchanges();

    // Assert
    expect(await call("a", "list_proposals")).toEqual([]);
  });

  it("同じ利用者の別の招待キーで接続した時、HTTPで登録した品をMCPから確認できること", async () => {
    // Arrange
    const key = "f".repeat(64);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    await d1.db
      .prepare("INSERT INTO invitations VALUES (?,?)")
      .bind(new Uint8Array(hash).toHex(), "a")
      .run();

    // Act
    const registered = await finishVideo({ DB: d1.db, PHOTOS: d1.photos }, key, {
      videoAnalysis: { title: "本", description: "本", tags: ["本"] },
    });
    const inventory = await call("a", "list_items");

    // Assert
    expect(registered.status).toBe(200);
    expect(inventory).toMatchObject([{ description: "本" }]);
  });

  it("専用URLでMCPツールを取得した時、HTTP APIと同じ18操作を利用できること", async () => {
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
    const res = await app.request(
      "/mcp/" + "a".repeat(64),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      },
      { DB: d1.db },
    );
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
    { photo: "https://example.org/book.jpg", tags: ["本"] },
    { videoAnalysis: { ...book, title: " " } },
    { videoAnalysis: { ...book, description: "" } },
    { videoAnalysis: { ...book, tags: [] } },
    { videoAnalysis: book, video: "data:video/mp4;base64,AAAA" },
    { videoAnalysis: book, owner: "b" },
  ])("登録内容が不正な時、品を保存しないこと（%j）", async (input) => {
    // Arrange
    const user = "a";

    // Act
    const result = await call(user, "review_item", { captureId: "a".repeat(64), ...input });

    // Assert
    expect(result).toBe("error");
    expect(await call(user, "list_items")).toEqual([]);
  });
});

describe("AIの商品検索と自動提案", () => {
  it("自然文で検索した時、語句が一致した品と検索に依存しない未回答提案を分けて返すこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    const id = await list("c", "キャンプ用ケトル", "靴");
    await services(d1.db).findExchanges();

    // Act
    const result = await call("a", "search_items", { query: "キャンプで使えるケトルを探して" });

    // Assert
    expect(result).toMatchObject({
      items: [{ id, description: "キャンプ用ケトル" }],
      recommendations: [{ status: "pending", decision: null, receive: { description: "時計" } }],
    });
    expect(await call("a", "list_interests")).toEqual([]);
  });

  it("キーワードと必須タグを併用した時、公開中の他人の品の検索用情報だけが返ること", async () => {
    // Arrange
    const description = "軽いＡＢＣテント";
    const register = async (user: string, tags: Array<string>) =>
      parse(
        object({ id: string() }),
        await publish(user, {
          videoAnalysis: { title: "テント", description, tags },
        }),
      ).id;
    const tags = ["キャンプ", "美品"];
    const id = await register("b", tags);
    for (const [user, itemId, searchable] of [
      ["a", await register("a", tags), true],
      ["b", id, true],
      ["c", await register("c", tags), false],
      ["d", await register("d", ["キャンプ"]), true],
    ] as const) {
      await call(user, "set_conditions", { itemId, alternatives: [["時計"]], searchable });
    }
    await register("c", tags);

    // Act
    const result = await call("a", "search_items", { keywords: ["abc", "バーナー"], tags });

    // Assert
    expect(result).toEqual({
      items: [{ id, title: "テント", description, tags }],
      nextOffset: null,
      recommendations: [],
    });
  });

  it("タグ検索をページ分けした時、未交換の品を重複なく取得できること", async () => {
    // Arrange
    const ids = [await list("b", "ＣＤ", "本"), await list("c", "ＣＤ", "時計")].sort();

    // Act
    const first = await call("a", "search_items", { tags: ["cd"], limit: 1 });
    const second = await call("a", "search_items", { tags: ["cd"], limit: 1, offset: 1 });

    // Assert
    expect(first).toMatchObject({ items: [{ id: ids[0] }], nextOffset: 1 });
    expect(second).toMatchObject({ items: [{ id: ids[1] }], nextOffset: null });
  });

  it("検索した品を候補に追加した時、タグ条件を維持しながら循環を提案し全員承認後は検索対象から外すこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    const targetId = await list("b", "バーナー", "靴");
    await list("c", "靴", "本");
    await services(d1.db).findExchanges();
    const before = await call("a", "list_proposals");

    // Act
    await call("a", "register_interest", { itemId, targetId });
    await call("a", "register_interest", { itemId, targetId });
    await services(d1.db).findExchanges();
    const interests = await call("a", "list_interests");
    const proposals = await call("a", "list_proposals");
    const id = await proposal("a");
    await vote("a", id);
    const afterVote = await call("a", "search_items", { tags: ["バーナー"] });
    await vote("b", id);
    const last = await vote("c", id);

    // Assert
    expect(before).toEqual([]);
    expect(interests).toMatchObject([{ itemId, targetId }]);
    expect(proposals).toMatchObject([
      {
        size: 3,
        reason: expect.stringContaining("候補"),
        decision: null,
        receive: { id: targetId },
      },
    ]);
    expect(afterVote).toMatchObject({ recommendations: [] });
    expect(last).toEqual({ status: "accepted" });
    expect(await call("a", "list_items")).toMatchObject([{ criteria: [["時計"]] }]);
    expect(await call("a", "search_items", { tags: ["バーナー"] })).toMatchObject({ items: [] });
  });

  it.each(["解除", "非公開"])(
    "個別候補を%sにした時、その候補に依存する提案だけを無効にすること",
    async (action) => {
      // Arrange
      const itemId = await list("a", "本", "時計");
      const targetId = await list("b", "靴", "本");
      await list("c", "時計", "本");
      await call("a", "register_interest", { itemId, targetId });
      await services(d1.db).findExchanges();
      const before = await call("b", "list_proposals");

      // Act
      if (action === "解除") {
        await call("a", "remove_interest", { itemId, targetId });
      } else {
        await call("b", "set_conditions", {
          itemId: targetId,
          alternatives: [["本"]],
          searchable: false,
        });
      }
      await services(d1.db).findExchanges();

      // Assert
      expect(before).toMatchObject([{ status: "pending" }]);
      expect(await call("b", "list_proposals")).toMatchObject([{ status: "cancelled" }]);
      expect(await call("c", "list_proposals")).toMatchObject([{ status: "pending" }]);
      expect(await call("a", "list_interests")).toEqual([]);
    },
  );

  it("他人の品を操作したり本人の品や非公開品を指定した時、個別候補に追加できないこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    const targetId = await list("b", "時計", "本");
    const mine = await list("a", "靴", "時計");

    // Act
    const foreign = await call("c", "register_interest", { itemId, targetId });
    const self = await call("a", "register_interest", { itemId, targetId: mine });
    await call("b", "set_conditions", {
      itemId: targetId,
      alternatives: [["本"]],
      searchable: false,
    });
    const hidden = await call("a", "register_interest", { itemId, targetId });

    // Assert
    expect([foreign, self, hidden]).toEqual(["error", "error", "error"]);
  });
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

  it("条件なしで公開を指定した時、登録しないこと", async () => {
    // Arrange
    const input = { videoAnalysis: book, searchable: true };

    // Act
    const result = await publish("a", input);

    // Assert
    expect(result).toBe("error");
    expect(await call("a", "list_items")).toEqual([]);
  });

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
    expect(other).toBe("error");
    expect(after).toEqual(before);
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
    const hidden = await register("b", {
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
    expect(hidden).toEqual(expect.any(String));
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
    expect(result).toBe("error");
  });

  it("上限を超える引数を指定した時、項目名を含むエラーを返すこと", async () => {
    // Arrange
    const body = { keywords: ["本"], limit: 50 };

    // Act
    const res = await app.request(
      "/api/search_items",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + "a".repeat(64), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { DB: d1.db },
    );

    // Assert
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(expect.stringContaining("limit"));
  });
});

describe("タグの不一致の検知", () => {
  it("英語の語句で検索して一致しない時、空の結果と日本語に言い換える手順を返すこと", async () => {
    // Arrange
    await list("b", "キャンプ用のステンレスケトル", "本");

    // Act
    const result = await call("a", "search_items", { query: "camp kettle" });

    // Assert
    expect(result).toMatchObject({
      items: [],
      nextOffset: null,
      hint: expect.stringContaining("カタカナ"),
    });
  });

  it("他の利用者の公開中の品がない時、検索の空の結果にその旨を返すこと", async () => {
    // Act
    const result = await call("a", "search_items", { query: "ケトル" });

    // Assert
    expect(result).toMatchObject({
      items: [],
      hint: expect.stringContaining("公開中の品はありません"),
    });
  });

  it("公開中の品のどれにも一致しない英語の希望を設定した時、該当する希望だけを警告に含めること", async () => {
    // Arrange
    await list("b", "双眼鏡", "時計");
    const itemId = await register("a", { description: "文庫本", tags: ["本"] });

    // Act
    const result = await call("a", "set_conditions", {
      itemId,
      alternatives: [["camera"], ["双眼鏡"]],
    });

    // Assert
    expect(result).toMatchObject({
      status: "listed",
      warnings: [{ code: "no_matching_listings", alternatives: [["camera"]] }],
    });
  });

  it("希望がすべて公開中の品に一致する時、登録結果に警告を含めないこと", async () => {
    // Arrange
    await list("b", "双眼鏡", "時計");

    // Act
    const result = await publish("a", {
      videoAnalysis: book,
      searchable: true,
      alternatives: [["双眼鏡"]],
    });

    // Assert
    expect(result).toMatchObject({ status: "listed" });
    expect(result).not.toHaveProperty("warnings");
  });

  it("交換が成立し得る品がない時、交換相手の候補にタグの表記を見直す手順を返すこと", async () => {
    // Arrange
    const itemId = await list("a", "book", "双眼鏡");
    await list("b", "双眼鏡", "本");

    // Act
    const result = await call("a", "find_exchange_candidates", { itemId });

    // Assert
    expect(result).toMatchObject({ candidates: [], hint: expect.stringContaining("表記") });
  });
});

describe("品物の削除", () => {
  it("提案に含まれる品を削除した時、品と関連する提案が全員の一覧から消え再探索でも提案されないこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    await vote("b", await proposal("a"));

    // Act
    const result = await call("a", "remove_item", { itemId });
    await services(d1.db).findExchanges();

    // Assert
    expect(result).toEqual({ id: itemId, removed: true });
    expect(await call("a", "list_items")).toEqual([]);
    expect(await call("a", "list_proposals")).toEqual([]);
    expect(await call("b", "list_proposals")).toEqual([]);
    expect(await call("b", "browse_items")).toMatchObject({ items: [] });
  });

  it("他人が個別候補に追加した品を削除した時、相手の候補からも消えること", async () => {
    // Arrange
    const targetId = await list("a", "本", "時計");
    const itemId = await list("b", "靴", "鞄");
    await call("b", "register_interest", { itemId, targetId });

    // Act
    await call("a", "remove_item", { itemId: targetId });

    // Assert
    expect(await call("b", "list_interests")).toEqual([]);
  });

  it("他人の品を指定した時、削除しないこと", async () => {
    // Arrange
    const itemId = await list("b", "時計", "本");

    // Act
    const result = await call("a", "remove_item", { itemId });

    // Assert
    expect(result).toBe("error");
    expect(await call("b", "list_items")).toMatchObject([{ id: itemId }]);
  });

  it("交換済みの品を指定した時、削除せず提案の履歴を残すこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");
    await vote("a", id);
    await vote("b", id);

    // Act
    const result = await call("a", "remove_item", { itemId });

    // Assert
    expect(result).toBe("error");
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "accepted" }]);
  });
});

it("提案に自分だけが承認した時、次回の定期報告で自分と相手の回答待ちが区別されること", async () => {
  // Arrange
  await list("a", "本", "洗濯機");
  await list("b", "洗濯機", "本");
  await services(d1.db).findExchanges();
  await vote("a", await proposal("a"));

  // Act
  await services(d1.db).findExchanges();
  const mine = await call("a", "matching_report");
  const theirs = await call("b", "matching_report");

  // Assert
  expect(mine).toEqual({
    report: {
      checkedAt: expect.any(Number),
      searching: 1,
      drafts: 0,
      unanswered: 0,
      waiting: 1,
      exchanged: 0,
    },
  });
  expect(theirs).toMatchObject({ report: { unanswered: 1, waiting: 0 } });
});

describe("チャットでの動画解析", () => {
  it("撮影方法を尋ねた時、撮影リンクを返して商品を登録しないこと", async () => {
    // Arrange
    const user = "a";

    // Act
    const guide = await call(user, "prepare_item");

    // Assert
    expect(guide).toMatchObject({
      status: "awaiting_video",
      instructions: expect.stringContaining("撮影したよ"),
    });
    expect(guide).toHaveProperty("captureUrl");
    expect(await call(user, "list_items")).toEqual([]);
  });
  it("動画解析結果と交換希望を登録した時、タイトルで検索できて希望は本人にだけ表示されること", async () => {
    // Arrange
    const videoAnalysis = {
      title: "青いフィルムカメラ",
      description: "右側面に小さな傷",
      tags: ["カメラ"],
    };

    // Act
    await publish("a", {
      videoAnalysis,
      preference: "洗濯機がほしい",
      alternatives: [["洗濯機"]],
      searchable: true,
    });
    const result = await call("b", "search_items", { keywords: ["フィルム"] });

    // Assert
    expect(result).toMatchObject({ items: [videoAnalysis] });
    expect(JSON.stringify(result)).not.toContain("洗濯機");
    expect(await call("a", "list_items")).toMatchObject([
      { ...videoAnalysis, photo: null, preference: "洗濯機がほしい", criteria: [["洗濯機"]] },
    ]);
  });
});

const env = () => ({ DB: d1.db, PHOTOS: d1.photos });
async function message(operation: string, input: object) {
  const response = await api(env(), "a".repeat(64), operation, input);
  return { status: response.status, message: parse(string(), await response.json()) };
}

describe("操作できない理由の案内", () => {
  it("撮影前に元動画を求めた時、撮影の確定を促す理由を返すこと", async () => {
    // Arrange
    const { captureId } = parse(object({ captureId: string() }), await call("a", "prepare_item"));

    // Act
    const result = await message("get_capture_video", { captureId });

    // Assert
    expect(result).toEqual({ status: 400, message: expect.stringContaining("撮影がまだ確定") });
  });

  it("撮影した動画を取得する前に登録案を出した時、動画の確認を促す理由を返すこと", async () => {
    // Arrange
    const { captureId, captureUrl } = parse(
      object({ captureId: string(), captureUrl: string() }),
      await call("a", "prepare_item"),
    );
    await postVideo(env(), captureUrl);

    // Act
    const result = await message("review_item", { captureId, videoAnalysis: book });

    // Assert
    expect(result).toEqual({ status: 400, message: expect.stringContaining("get_capture_video") });
  });

  it("交換済みの品の条件を変更した時、存在しない品とは別の理由を返すこと", async () => {
    // Arrange
    const mine = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    await vote("a", await proposal("a"));
    await vote("b", await proposal("b"));
    const terms = { alternatives: [["靴"]] };

    // Act
    const exchanged = await message("set_conditions", { itemId: mine, ...terms });
    const unknown = await message("set_conditions", { itemId: crypto.randomUUID(), ...terms });

    // Assert
    expect(exchanged.message).toContain("交換済み");
    expect(unknown.message).toContain("見つかりません");
  });

  it("回答済みの提案にもう一度回答した時、回答済みで変更できない理由を返すこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const proposalId = await proposal("a");
    await vote("a", proposalId);

    // Act
    const result = await message("respond_to_proposal", { proposalId, decision: "decline" });

    // Assert
    expect(result).toEqual({ status: 400, message: expect.stringContaining("回答済み") });
  });
});

it("一致したタグを保存する前に作られた提案がある時、当時の理由をそのまま表示すること", async () => {
  // Arrange
  await list("a", "本", "時計");
  await list("b", "時計", "本");
  await services(d1.db).findExchanges();
  await d1.db.prepare("UPDATE participants SET matched_tags=NULL, reason='以前の形式の理由'").run();

  // Act
  const offers = await call("a", "list_proposals");

  // Assert
  expect(offers).toMatchObject([{ reason: "以前の形式の理由" }]);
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
