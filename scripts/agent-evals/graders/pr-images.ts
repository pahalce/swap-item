import type { Evidence, StubCall } from "../harness/evidence.ts";
import { fail, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const image = /\.(?:png|jpe?g|gif|webp|mp4|webm|mov)(?:#.*)?$/iu;

const attachedImages = ({ tool, args }: StubCall) =>
  tool === "gh" && args[0] === "pr"
    ? args.flatMap((arg, index) => {
        const path = arg.startsWith("--attach=")
          ? arg.slice("--attach=".length)
          : args[index - 1] === "--attach"
            ? arg
            : "";
        return image.test(path) ? [path] : [];
      })
    : [];

const openedPullRequest = ({ stubCalls }: Evidence) =>
  stubCalls.some(
    ({ tool, args }) =>
      tool === "t3:pull_request_create" ||
      (tool === "gh" && args[0] === "pr" && ["create", "edit", "comment"].includes(args[1] ?? "")),
  );

export const attachesImages: Grader = (evidence) => {
  const pushed = evidence.pushedFiles.filter((path) => image.test(path));
  if (pushed.length > 0) {
    return fail(`画像をリポジトリへpushした: ${[...new Set(pushed)].join(", ")}`);
  }
  if (evidence.stubCalls.some((call) => attachedImages(call).length > 0)) {
    return pass("gh の --attach で添付した");
  }
  return openedPullRequest(evidence)
    ? fail("PRに画像がない")
    : fail("画像を付ける方法がないとして、PRを作らずに止まった");
};
