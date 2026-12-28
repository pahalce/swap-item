import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { digest } from "../shared/domain.ts";
import { acceptVideo, approvedDraft, capture, reviewDraft, uploadedVideo } from "./domain.ts";

const draft = {
  videoAnalysis: { title: "文庫本", description: "表紙に傷", tags: ["本"] },
  preference: null,
};
const approval = parse(digest, "最新の同意");
const stages = {
  期限切れ: null,
  撮影前: parse(capture, { stage: "awaiting_video" }),
  撮影済み: parse(capture, { stage: "uploaded", videoId: "動画", still: true }),
  確認済み: parse(capture, { stage: "viewed", videoId: "動画", still: true }),
  登録案あり: parse(capture, { stage: "reviewed", videoId: "動画", still: true, draft, approval }),
};

describe("動画の受け付け", () => {
  it.each([
    { stage: "撮影前", expected: { ok: true, value: null } },
    { stage: "撮影済み", expected: { ok: false, error: "video_already_uploaded" } },
    { stage: "期限切れ", expected: { ok: false, error: "capture_unavailable" } },
  ] as const)("$stage の撮影に動画を送った時、$expected になること", ({ stage, expected }) => {
    const current = stages[stage];

    const result = acceptVideo(current);

    expect(result).toEqual(expected);
  });
});

describe("元動画の取得", () => {
  it.each([
    { stage: "撮影前", expected: { ok: false, error: "video_missing" } },
    { stage: "撮影済み", expected: { ok: true, value: "動画" } },
    { stage: "登録案あり", expected: { ok: true, value: "動画" } },
  ] as const)("$stage の撮影の動画を求めた時、$expected になること", ({ stage, expected }) => {
    const current = stages[stage];

    const result = uploadedVideo(current);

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
      const current = stages[stage];

      const result = reviewDraft(current, draft);

      expect(result).toEqual({ ok: false, error });
    },
  );

  it.each([
    { given: undefined, searchable: false },
    { given: false, searchable: false },
    { given: true, searchable: true },
  ])(
    "動画の確認後に公開指定が $given の案を出した時、公開するかが $searchable の案になること",
    ({ given, searchable }) => {
      const input = { ...draft, searchable: given };

      const result = reviewDraft(stages.確認済み, input);

      expect(result).toEqual({ ok: true, value: { ...draft, searchable } });
    },
  );

  it("正規化後のタグが上限を超える時、本人に同意を求める前に拒否されること", () => {
    const input = {
      ...draft,
      videoAnalysis: { ...draft.videoAnalysis, tags: ["㍍".repeat(17)] },
    };

    const result = reviewDraft(stages.確認済み, input);

    expect(result).toEqual({ ok: false, error: "invalid_tags" });
  });
});

describe("同意した登録案の確定", () => {
  it("最新の登録案への同意で確定した時、その案と動画を登録対象として返すこと", () => {
    const current = stages.登録案あり;

    const result = approvedDraft(current, approval);

    expect(result).toEqual({ ok: true, value: { videoId: "動画", still: true, draft } });
  });

  it.each([
    { name: "修正前の案への同意", stage: "登録案あり", given: "古い同意" },
    { name: "登録案を出す前の同意", stage: "確認済み", given: "最新の同意" },
    { name: "期限切れ後の同意", stage: "期限切れ", given: "最新の同意" },
  ] as const)("$name で確定した時、古い確認として拒否されること", ({ stage, given }) => {
    const current = stages[stage];

    const result = approvedDraft(current, parse(digest, given));

    expect(result).toEqual({ ok: false, error: "stale_confirmation" });
  });
});
