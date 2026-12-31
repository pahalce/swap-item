import { object, parse, string } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { book, rejected, setupMcp } from "../tests/mcp.ts";
import { postVideo } from "../tests/video.ts";
import { handover } from "../web/handover.ts";

const { d1, call, page, publish, list, like, match, vote } = setupMcp();

afterEach(() => {
  vi.restoreAllMocks();
});

describe("品物の削除", () => {
  it("マッチに含まれる品を削除した時、品と関連するマッチが全員の一覧から消えること", async () => {
    const itemId = await list("a", "本");
    const id = await match("a", itemId, "b", await list("b", "時計"));
    await vote("b", id);

    const result = await call("a", "remove_item", { itemId });

    expect(result).toMatchObject({ id: itemId, removed: true });
    expect(await call("a", "list_items")).toMatchObject({ items: [] });
    expect(await call("a", "list_proposals")).toMatchObject({ proposals: [] });
    expect(await call("b", "list_proposals")).toMatchObject({ proposals: [] });
    expect(await call("b", "browse_items")).toMatchObject({ items: [] });
  });

  it("他人が「ほしい」に入れた品を削除した時、相手の「ほしい」からも消えること", async () => {
    const targetId = await list("a", "本");
    const itemId = await list("b", "靴");
    await call("b", "register_interest", { itemId, targetId });

    await call("a", "remove_item", { itemId: targetId });

    expect(await call("b", "list_interests")).toMatchObject({ interests: [] });
  });

  it("他人の品を指定した時、削除しないこと", async () => {
    const itemId = await list("b", "時計");

    const result = await call("a", "remove_item", { itemId });

    expect(result).toEqual(rejected("見つかりません"));
    expect(await call("b", "list_items")).toMatchObject({ items: [{ id: itemId }] });
  });

  it("交換済みの品を指定した時、削除せずマッチの履歴を残すこと", async () => {
    const itemId = await list("a", "本");
    const id = await match("a", itemId, "b", await list("b", "時計"));
    await vote("a", id);
    await vote("b", id);

    const result = await call("a", "remove_item", { itemId });

    expect(result).toEqual(rejected("交換済みの品"));
    expect(await call("a", "list_proposals")).toMatchObject({
      proposals: [{ status: "交換成立" }],
    });
  });
});

describe("品物の削除の競合", () => {
  it("削除の直前に新しいマッチが作られた時、品が残っていて再試行できると案内すること", async () => {
    const itemId = await list("a", "本");
    const theirs = await list("b", "時計");
    await like("a", itemId, theirs);
    const batch = d1.db.batch.bind(d1.db);
    vi.spyOn(d1.db, "batch").mockImplementationOnce(async (statements) => {
      await like("b", theirs, itemId);
      return batch(statements);
    });
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    const conflicted = await call("a", "remove_item", { itemId });
    const remaining = await call("a", "list_items");
    const retried = await call("a", "remove_item", { itemId });

    expect(conflicted).toEqual(rejected("品は残っています"));
    expect(remaining).toMatchObject({ items: [{ id: itemId }] });
    expect(retried).toMatchObject({ id: itemId, removed: true });
  });
});

describe("チャットでの動画解析", () => {
  it("撮影方法を尋ねた時、撮影リンクを返して商品を登録しないこと", async () => {
    const user = "a";

    const guide = await call(user, "prepare_item");

    expect(guide).toMatchObject({
      status: "awaiting_video",
      instructions: expect.stringContaining("撮影したよ"),
    });
    expect(guide).toHaveProperty("captureUrl");
    expect(await call(user, "list_items")).toMatchObject({ items: [] });
  });
  it("撮影リンクを渡す時、動画が音声も含めてだれに見えるかと、映さないものを、撮る前に伝えられること", async () => {
    const guide = await call("a", "prepare_item");

    expect(guide).toMatchObject({ instructions: expect.stringContaining("音声") });
    expect(guide).toMatchObject({ instructions: expect.stringContaining("ログイン") });
    expect(guide).toMatchObject({ instructions: expect.stringContaining("製造番号") });
  });
  it("撮影リンクを渡す時、受け渡しができるかを、撮る前に伝えられること", async () => {
    const guide = await call("a", "prepare_item");

    expect(guide).toMatchObject({ instructions: expect.stringContaining(handover) });
  });
  it("登録案に同意して交換希望を伝えた時、タイトルで検索できて希望は本人にだけ表示されること", async () => {
    const draft = {
      title: "青いフィルムカメラ",
      description: "右側面に小さな傷",
      tags: ["カメラ"],
    };

    await publish("a", draft, { preference: "洗濯機がほしい", searchable: true });
    const result = await call("b", "search_items", { keywords: ["フィルム"] });

    expect(result).toMatchObject({ items: [draft] });
    expect(JSON.stringify(result)).not.toContain("洗濯機");
    expect(await call("a", "list_items")).toMatchObject({
      items: [{ ...draft, preference: "洗濯機がほしい" }],
    });
  });
});

describe("ほしい品を探す手がかり", () => {
  it("希望メモのある品の交換が成立した時、その品のメモだけが一覧に出なくなること", async () => {
    const exchanged = parse(
      object({ id: string() }),
      await publish("a", book, { preference: "自転車がほしい", searchable: true }),
    ).id;
    await publish("a", book, { preference: "靴がほしい", searchable: true });
    await publish("a", book, { preference: "洗濯機がほしい", searchable: false });
    const id = await match("a", exchanged, "b", await list("b", "時計"));
    await vote("a", id);
    await vote("b", id);

    const mine = await call("a", "list_items");

    expect(mine).toMatchObject({
      items: [
        { id: exchanged, status: "交換済み" },
        { preference: "靴がほしい", status: "公開中" },
        { preference: "洗濯機がほしい", status: "非公開" },
      ],
    });
    expect(JSON.stringify(mine)).not.toContain("自転車がほしい");
  });
});

describe("希望メモの変更", () => {
  it("公開中の品のメモを変えた時、公開したまま、新しいメモが本人にだけ見えること", async () => {
    const { id: itemId } = parse(
      object({ id: string() }),
      await publish("a", book, { preference: "靴がほしい", searchable: true }),
    );

    const changed = await call("a", "set_preference", { itemId, preference: " 自転車がほしい " });
    const seenByOther = await call("b", "browse_items");

    expect(changed).toMatchObject({ id: itemId, preference: "自転車がほしい", status: "公開中" });
    expect(await call("a", "list_items")).toMatchObject({
      items: [{ preference: "自転車がほしい" }],
    });
    expect(seenByOther).toMatchObject({ items: [{ id: itemId }] });
    expect(JSON.stringify(seenByOther)).not.toContain("自転車");
  });

  it("登録した品のメモを消した時、希望なしで登録した品と同じメモなしになること", async () => {
    const { id: itemId } = parse(
      object({ id: string() }),
      await publish("a", book, { preference: "靴がほしい" }),
    );
    await publish("a", book, { preference: null });

    await call("a", "set_preference", { itemId, preference: null });

    expect(await call("a", "list_items")).toMatchObject({
      items: [{ preference: null }, { preference: null }],
    });
  });

  it("空白だけのメモを指定した時、断って元のメモを残すこと", async () => {
    const { id: itemId } = parse(
      object({ id: string() }),
      await publish("a", book, { preference: "靴がほしい" }),
    );

    const result = await call("a", "set_preference", { itemId, preference: " " });

    expect(result).toEqual(rejected("入力形式を確認してください。preference: "));
    expect(await call("a", "list_items")).toMatchObject({ items: [{ preference: "靴がほしい" }] });
  });

  it("他人の品を指定した時、存在しない品と同じ理由で断り、メモを変えないこと", async () => {
    const itemId = await list("b", "時計");

    const others = await call("a", "set_preference", { itemId, preference: "靴がほしい" });
    const unknown = await call("a", "set_preference", {
      itemId: crypto.randomUUID(),
      preference: "靴がほしい",
    });

    expect(others).toEqual(rejected("見つかりません"));
    expect(others).toEqual(unknown);
    expect(await call("b", "list_items")).toMatchObject({ items: [{ preference: null }] });
  });

  it("交換済みの品を指定した時、交換済みと伝え、本人の画面に出るメモを変えないこと", async () => {
    const { id: itemId } = parse(
      object({ id: string() }),
      await publish("a", book, { preference: "自転車がほしい", searchable: true }),
    );
    const id = await match("a", itemId, "b", await list("b", "時計"));
    await vote("a", id);
    await vote("b", id);

    const result = await call("a", "set_preference", { itemId, preference: "靴がほしい" });

    expect(result).toEqual(rejected("交換済み"));
    expect(await page("a", "/items/mine")).toContain("自転車がほしい");
  });
});

describe("操作できない理由の案内", () => {
  it("撮影前に元動画を求めた時、撮影の確定を促す理由を返すこと", async () => {
    const { captureId } = parse(object({ captureId: string() }), await call("a", "prepare_item"));

    const result = await call("a", "get_capture_video", { captureId });

    expect(result).toEqual(rejected("動画がまだ届いていません"));
  });

  it.each([{ field: "searchable" }, { field: "preference" }])(
    "本人の答えの $field を渡さずに登録を頼んだ時、足りない項目名を返して登録しないこと",
    async ({ field }) => {
      const result = await publish("a", book, { [field]: undefined });

      expect(result).toEqual(rejected(`${field}: `));
      expect(await call("a", "list_items")).toMatchObject({ items: [] });
    },
  );

  it("撮影した動画を取得する前に登録案を出した時、動画の確認を促す理由を返すこと", async () => {
    const { captureId, captureUrl } = parse(
      object({ captureId: string(), captureUrl: string() }),
      await call("a", "prepare_item"),
    );
    await postVideo({ DB: d1.db, PHOTOS: d1.photos }, captureUrl);

    const result = await call("a", "review_item", { captureId, ...book });

    expect(result).toEqual(rejected("get_capture_video"));
  });

  it("交換済みの品の公開を変えようとした時、存在しない品とは別の理由を返すこと", async () => {
    const mine = await list("a", "本");
    const id = await match("a", mine, "b", await list("b", "時計"));
    await vote("a", id);
    await vote("b", id);

    const exchanged = await call("a", "set_visibility", { itemId: mine, searchable: false });
    const unknown = await call("a", "set_visibility", {
      itemId: crypto.randomUUID(),
      searchable: false,
    });

    expect(exchanged).toEqual(rejected("交換済み"));
    expect(unknown).toEqual(rejected("見つかりません"));
  });
});
