import { describe, expect, it } from "vite-plus/test";
import { findingsIn, stopReason } from "./findings.ts";

const mutant = (id: string, status: string) => ({
  id,
  status,
  replacement: "true",
  location: { start: { line: 2, column: 8 }, end: { line: 2, column: 13 } },
});
const reportOf = (...mutants: Array<ReturnType<typeof mutant>>) =>
  JSON.stringify({
    files: { "src/modules/item/domain.ts": { source: "const n = 1;\nreturn n > 3;", mutants } },
  });

describe("mutation testの指摘", () => {
  it("検出済み・型エラー・記録済みの変更が混ざる時、見逃した変更だけを指摘すること", () => {
    const report = reportOf(
      mutant("検出", "Killed"),
      mutant("型エラー", "CompileError"),
      mutant("記録済み", "Ignored"),
      mutant("生存", "Survived"),
      mutant("未到達", "NoCoverage"),
    );

    const findings = findingsIn(report);

    expect(findings.map(({ id }) => id)).toEqual(["生存", "未到達"]);
    expect(findings[0]?.text).toContain("src/modules/item/domain.ts:2");
    expect(findings[0]?.text).toContain("n > 3 → true (id: 生存)");
  });
});

describe("作業の終了を止める理由", () => {
  const findings = [
    { id: "前からある指摘", text: "前の行" },
    { id: "新しい指摘", text: "新しい行" },
  ];

  it("まだ伝えていない指摘がある時、その指摘だけを伝えて止めること", () => {
    const reason = stopReason(findings, ["前からある指摘"]);

    expect(reason).toContain("新しい行");
    expect(reason).not.toContain("前の行");
  });

  it.each([
    { name: "すべて伝え終えた", current: findings },
    { name: "指摘がない", current: [] },
  ])("$name 時、止めないこと", ({ current }) => {
    const reason = stopReason(current, ["前からある指摘", "新しい指摘"]);

    expect(reason).toBeNull();
  });
});
