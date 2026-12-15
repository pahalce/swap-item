import { describe, expect, it } from "vite-plus/test";
import { checkedAtText, reportAdvice, reportStats } from "./report.ts";

const report = { checkedAt: 0, searching: 0, drafts: 0, unanswered: 0, waiting: 0, exchanged: 0 };

describe("レポートから次の行動を決める", () => {
  it.each([
    [
      "自分の回答待ちと相手の回答待ちが両方ある",
      { unanswered: 1, waiting: 2, searching: 3 },
      "answer",
    ],
    ["相手の回答待ちだけがある", { waiting: 1, searching: 3 }, "wait"],
    ["提案がなく探索対象の品がある", { searching: 2 }, "searching"],
    ["探索対象の品がない", { drafts: 2, exchanged: 1 }, "idle"],
  ] as const)("%s 時、%j が案内されること", (_, counts, expected) => {
    // Act
    const advice = reportAdvice({ ...report, ...counts });

    // Assert
    expect(advice).toBe(expected);
  });
});

describe("レポートの表示", () => {
  it("件数を表示する時、探索対象から交換済みまでの5項目が決まった順に並ぶこと", () => {
    // Arrange
    const counts = { ...report, searching: 1, drafts: 2, unanswered: 3, waiting: 4, exchanged: 5 };

    // Act
    const stats = reportStats(counts);

    // Assert
    expect(stats).toEqual([
      { label: "探索対象", value: 1 },
      { label: "条件未設定", value: 2 },
      { label: "あなたの回答待ち", value: 3 },
      { label: "相手の回答待ち", value: 4 },
      { label: "交換済み", value: 5 },
    ]);
  });

  it("集計時刻を表示する時、端末の設定にかかわらず日本時間になること", () => {
    // Arrange: 2026-12-15 15:30 UTC is 00:30 the next day in Japan.
    const checkedAt = Date.UTC(2026, 11, 15, 15, 30);

    // Act
    const text = checkedAtText(checkedAt);

    // Assert
    expect(text).toBe("2026/12/16 0:30");
  });
});
