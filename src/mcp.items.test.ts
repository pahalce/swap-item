import { object, parse, string } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { book, rejected, setupMcp } from "../tests/mcp.ts";
import { postVideo } from "../tests/video.ts";
import { services } from "./composition.ts";

const { d1, call, message, publish, list, proposal, vote } = setupMcp();

afterEach(() => {
  vi.restoreAllMocks();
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
    expect(result).toEqual(rejected("見つかりません"));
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
    expect(result).toEqual(rejected("交換済みの品"));
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "accepted" }]);
  });
});

describe("品物の削除の競合", () => {
  it("削除の直前に新しい提案が作られた時、品が残っていて再試行できると案内すること", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    const batch = d1.db.batch.bind(d1.db);
    vi.spyOn(d1.db, "batch").mockImplementationOnce(async (statements) => {
      await services(d1.db).findExchanges();
      return batch(statements);
    });
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    // Act
    const conflicted = await call("a", "remove_item", { itemId });
    const remaining = await call("a", "list_items");
    const retried = await call("a", "remove_item", { itemId });

    // Assert
    expect(conflicted).toEqual(rejected("品は残っています"));
    expect(remaining).toMatchObject([{ id: itemId }]);
    expect(retried).toEqual({ id: itemId, removed: true });
  });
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
    await postVideo({ DB: d1.db, PHOTOS: d1.photos }, captureUrl);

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
});
