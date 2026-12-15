import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { inventory } from "../../../../src/adapters/inbound/web.ts";
import { statusBadge, wantedAlternatives } from "./status.ts";

function item(fields: object) {
  const base = { id: "item-1", title: "本", description: null, photo: null, video: null };
  return parse(inventory, { items: [{ ...base, preference: null, tags: ["本"], ...fields }] })
    .items[0]!;
}

describe("品の状態の表示", () => {
  it.each([
    ["draft", "条件未設定", "pending"],
    ["private", "探索対象 · 検索非公開", "neutral"],
    ["listed", "探索対象 · 検索公開中", "live"],
    ["exchanged", "交換済み", "neutral"],
  ] as const)("状態が %s の時、「%s」と表示されること", (status, label, tone) => {
    // Act
    const badge = statusBadge(status);

    // Assert
    expect(badge).toEqual({ label, tone });
  });
});

describe("探索条件の表示", () => {
  it("条件を設定済みの時、いずれかを満たせばよい候補ごとに必要なタグが並ぶこと", () => {
    // Arrange
    const listed = item({ status: "listed", criteria: [["カメラ"], ["双眼鏡", "防水"]] });

    // Act
    const wanted = wantedAlternatives(listed);

    // Assert
    expect(wanted).toEqual([["カメラ"], ["双眼鏡", "防水"]]);
  });

  it.each([
    ["条件未設定の下書き", { status: "draft" }],
    ["条件なしで交換済みになった品", { status: "exchanged", criteria: null }],
  ])("%s の時、条件が空になること", (_, fields) => {
    // Act
    const wanted = wantedAlternatives(item(fields));

    // Assert
    expect(wanted).toEqual([]);
  });
});
