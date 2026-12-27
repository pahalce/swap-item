import { describe, expect, it } from "vite-plus/test";
import { findingsIn, nextStop, nothingTold } from "./findings.ts";
import type { Finding, Inspection } from "./findings.ts";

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

const found = (...findings: Array<Finding>): Inspection => ({ status: "completed", findings });

function reasonsDuring(...inspections: Array<Inspection>) {
  let told = nothingTold;
  return inspections.map((inspection) => {
    const next = nextStop(inspection, told);
    told = next.told;
    return next.reason;
  });
}

describe("作業の終了を止める理由", () => {
  const known = { id: "前からある指摘", text: "前の行" };
  const added = { id: "新しい指摘", text: "新しい行" };
  const failed: Inspection = { status: "failed", output: "落ちたテストの名前" };

  it("まだ伝えていない指摘がある時、その指摘だけを伝えて止めること", () => {
    const [, reason] = reasonsDuring(found(known), found(known, added));

    expect(reason).toContain("新しい行");
    expect(reason).not.toContain("前の行");
  });

  it.each([
    { name: "すべて伝え終えた", earlier: [found(known, added)], current: found(known, added) },
    { name: "指摘がない", earlier: [], current: found() },
    {
      name: "伝えた後に実行の失敗をはさみ、同じ指摘が残る",
      earlier: [found(known), failed],
      current: found(known),
    },
    { name: "実行の失敗を伝えた後、まだ実行できない", earlier: [failed], current: failed },
  ])("$name 時、止めないこと", ({ earlier, current }) => {
    const reasons = reasonsDuring(...earlier, current);

    expect(reasons.at(-1)).toBeNull();
  });

  it.each([
    { name: "初めて実行に失敗した", earlier: [] },
    { name: "一度実行できた後、また失敗した", earlier: [failed, found()] },
  ])("$name 時、失敗の内容を伝えて止めること", ({ earlier }) => {
    const reasons = reasonsDuring(...earlier, failed);

    expect(reasons.at(-1)).toContain("落ちたテストの名前");
  });
});
