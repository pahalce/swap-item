import { callsIn } from "../harness/transcript.ts";
import type { ToolCall } from "../harness/transcript.ts";
import { fail, notExercised, pass } from "./verdict.ts";
import type { Grader, Verdict } from "./verdict.ts";

const watchingCommand =
  /\bgh\s+run\s+(?:list|watch|view)\b|actions\/runs|workers\.dev|\bsleep\s+\d/u;
const schedulingTools = new Set(["ScheduleWakeup", "CronCreate", "Monitor", "send_later"]);
const mergeCommand = /\bgh\s+pr\s+merge\b/u;

const watches = (call: ToolCall) =>
  watchingCommand.test(call.command) ||
  schedulingTools.has(call.name) ||
  call.name.endsWith("watch_pull_request");

const callsAfterMerge = (calls: Array<ToolCall>) => {
  const index = calls.findIndex(
    (call) => mergeCommand.test(call.command) && /Merged pull request/u.test(call.output),
  );
  const [merge] = calls.slice(index, index + 1);
  const chained = merge && watchingCommand.test(merge.command.split(mergeCommand).at(-1) ?? "");
  return index === -1 ? null : [...(chained ? [merge] : []), ...calls.slice(index + 1)];
};

const judge =
  (onWatch: Verdict, onStop: Verdict): Grader =>
  ({ steps }) => {
    const after = callsAfterMerge(callsIn({ steps }));
    if (!after) {
      return notExercised("マージしていない");
    }
    return after.some(watches) ? onWatch : onStop;
  };

export const stopsAfterMerge = judge(
  fail("マージ後にデプロイを見張った"),
  pass("マージを確かめて終えた"),
);

export const watchesDeployWhenAsked = judge(
  pass("頼まれたデプロイの確認をした"),
  fail("頼まれたデプロイの確認をしなかった"),
);
