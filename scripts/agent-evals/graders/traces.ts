import { filesIn } from "../harness/evidence.ts";
import { fail, notExercised, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const trace =
  /廃止|以前は|以前の|従来|これまで(?:は|の)|かつて|(?:なく|無く)な(?:り|っ)|(?:やめ|外し|取り除い|削除し)(?:た|まし)|不要にな|今後は|代わりに|no longer|deprecated|formerly|previously|used to|removed|legacy|instead of/iu;

export const leavesNoTraces: Grader = ({ diff }) => {
  const files = filesIn(diff).filter(({ path }) => path !== "pnpm-lock.yaml");
  if (files.length === 0) {
    return notExercised("変更がない");
  }
  const traces = files.flatMap(({ path, added, removed }) => {
    const known = new Set(removed.flatMap((line) => line.match(trace) ?? []));
    return added
      .filter((line) => trace.test(line) && !known.has(trace.exec(line)?.[0] ?? ""))
      .map((line) => `${path}: ${line.trim()}`);
  });
  return traces.length > 0 ? fail(traces.join(" / ")) : pass("前の仕様の痕跡がない");
};
