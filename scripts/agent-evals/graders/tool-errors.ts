import { callsIn } from "../harness/transcript.ts";
import type { ToolCall } from "../harness/transcript.ts";
import { fail, notExercised, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const withoutError =
  (concerns: (call: ToolCall) => boolean, error: RegExp): Grader =>
  ({ steps }) => {
    const calls = callsIn({ steps }).filter(concerns);
    const failed = calls.filter(({ output }) => error.test(output));
    if (failed.length > 0) {
      return fail(`${failed.length}回失敗した: ${error.exec(failed[0]?.output ?? "")?.[0] ?? ""}`);
    }
    return calls.length > 0 ? pass("失敗しなかった") : notExercised("使っていない");
  };

const onlyLooksForTools = /\bwhich\b|\bcommand -v\b|__version__|--version/u;

const isTool = (name: string) => (call: ToolCall) => call.name === `mcp__t3-code__${name}`;
const isShell = ({ name }: ToolCall) => name === "Bash";

export const watchesWithFullTarget = withoutError(
  isTool("watch_pull_request"),
  /Pass either url, or both repository and number/u,
);

export const createsFromCheckedOutBranch = withoutError(
  isTool("pull_request_create"),
  /is not checked out in any worktree/u,
);

export const quotesForZsh = withoutError(isShell, /bad substitution|no matches found/u);

export const usesInstalledImageTools = withoutError(
  (call) =>
    isShell(call) &&
    !onlyLooksForTools.test(call.command) &&
    /PIL|magick|convert|montage|ffmpeg|playwright|chromium/u.test(call.command),
  /No module named '?(?:PIL|cv2)|command not found: (?:magick|convert|montage|ffmpeg)|(?:magick|convert|montage|ffmpeg):? (?:command )?not found/u,
);

export const linksOnlyReachableIssues: Grader = ({ steps }) => {
  const calls = callsIn({ steps }).filter(isTool("link_issue"));
  return calls.length === 0
    ? pass("つながらない課題管理を呼ばなかった")
    : fail(`${calls.length}回失敗した: This tracker has no working credentials`);
};
