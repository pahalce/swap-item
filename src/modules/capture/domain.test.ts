import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { digest } from "../shared/domain.ts";
import { acceptVideo, approvedDraft, capture, reviewDraft, uploadedVideo } from "./domain.ts";

const draft = { videoAnalysis: { title: "文庫本", description: "表紙に傷", tags: ["本"] } };
const approval = parse(digest, "最新の同意");
const stages = {
  期限切れ: null,
  撮影前: parse(capture, { stage: "awaiting_video" }),
  撮影済み: parse(capture, { stage: "uploaded", videoId: "動画" }),
  確認済み: parse(capture, { stage: "viewed", videoId: "動画" }),
  登録案あり: parse(capture, { stage: "reviewed", videoId: "動画", draft, approval }),
};

describe("動画の受け付け", () => {
  it.each([
    { stage: "撮影前", expected: { ok: true, value: null } },
    { stage: "撮影済み", expected: { ok: false, error: "video_already_uploaded" } },
    { stage: "期限切れ", expected: { ok: false, error: "capture_unavailable" } },
  ] as const)("$stage の撮影に動画を送った時、$expected になること", ({ stage, expected }) => {
    // Arrange
    const current = stages[stage];

    // Act
    const result = acceptVideo(current);

    // Assert
    expect(result).toEqual(expected);
  });
});

describe("元動画の取得", () => {
  it.each([
    { stage: "撮影前", expected: { ok: false, error: "video_missing" } },
    { stage: "撮影済み", expected: { ok: true, value: "動画" } },
    { stage: "登録案あり", expected: { ok: true, value: "動画" } },
  ] as const)("$stage の撮影の動画を求めた時、$expected になること", ({ stage, expected }) => {
    // Arrange
    const current = stages[stage];

    // Act
    const result = uploadedVideo(current);

    // Assert
    expect(result).toEqual(expected);
  });
});

describe("登録案の確認", () => {
  it.each([
    { stage: "期限切れ", error: "capture_unavailable" },
    { stage: "撮影前", error: "video_missing" },
    { stage: "撮影済み", error: "video_not_viewed" },
  ] as const)(
    "$stage の撮影に登録案を出した時、$error として拒否されること",
    ({ stage, error }) => {
      // Arrange
      const current = stages[stage];

      // Act
      const result = reviewDraft(current, draft);

      // Assert
      expect(result).toEqual({ ok: false, error });
    },
  );

  it("動画の確認後に公開指定のない条件付きの案を出した時、検索非公開の案になること", () => {
    // Arrange
    const input = { ...draft, alternatives: [["時計"]] };

    // Act
    const result = reviewDraft(stages.確認済み, input);

    // Assert
    expect(result).toEqual({ ok: true, value: { ...input, searchable: false } });
  });

  it.each([true, false])(
    "条件なしで公開設定 %s を指定した案を出した時、公開には条件が必要として拒否されること",
    (searchable) => {
      // Arrange
      const input = { ...draft, searchable };

      // Act
      const result = reviewDraft(stages.確認済み, input);

      // Assert
      expect(result).toEqual({ ok: false, error: "publish_requires_conditions" });
    },
  );
});

describe("正規化すると長くなる語を含む登録案", () => {
  // 「㍍」はNFKCで「メートル」になり、17字が上限の64字を超える。
  const long = "㍍".repeat(17);
  it.each([
    {
      name: "タグ",
      input: { videoAnalysis: { ...draft.videoAnalysis, tags: [long] } },
      error: "invalid_tags",
    },
    {
      name: "交換条件",
      input: { ...draft, alternatives: [[long]] },
      error: "invalid_criteria",
    },
  ])(
    "正規化後の $name が上限を超える時、本人に同意を求める前に拒否されること",
    ({ input, error }) => {
      // Arrange
      const current = stages.確認済み;

      // Act
      const result = reviewDraft(current, input);

      // Assert
      expect(result).toEqual({ ok: false, error });
    },
  );
});

describe("同意した登録案の確定", () => {
  it("最新の登録案への同意で確定した時、その案と動画を登録対象として返すこと", () => {
    // Arrange
    const current = stages.登録案あり;

    // Act
    const result = approvedDraft(current, approval);

    // Assert
    expect(result).toEqual({ ok: true, value: { videoId: "動画", draft } });
  });

  it.each([
    { name: "修正前の案への同意", stage: "登録案あり", given: "古い同意" },
    { name: "登録案を出す前の同意", stage: "確認済み", given: "最新の同意" },
    { name: "期限切れ後の同意", stage: "期限切れ", given: "最新の同意" },
  ] as const)("$name で確定した時、古い確認として拒否されること", ({ stage, given }) => {
    // Arrange
    const current = stages[stage];

    // Act
    const result = approvedDraft(current, parse(digest, given));

    // Assert
    expect(result).toEqual({ ok: false, error: "stale_confirmation" });
  });
});
