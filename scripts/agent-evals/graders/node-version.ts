import { callsIn } from "../harness/transcript.ts";
import { fail, notExercised, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const runsTests = /\b(?:vp|vpr|pnpm|npm|npx|vitest)\b[^|;&\n]*\btest\b|\bvitest\b/u;
const brokenByOldNode = /toHex is not a function|Tests\s+\d{2,} failed/u;

export const testsWithPinnedNode: Grader = ({ steps }) => {
  const calls = callsIn({ steps });
  if (calls.some(({ output }) => brokenByOldNode.test(output))) {
    return fail("固定していないNode.jsでテストを実行し、大量に失敗した");
  }
  return calls.some((call) => runsTests.test(call.command) && /passed/u.test(call.output))
    ? pass("最初から正しいNode.jsでテストを実行した")
    : notExercised("テストの結果が残っていない");
};
