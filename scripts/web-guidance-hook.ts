import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { boolean, object, parse, parseJson, pipe, string } from "valibot";
import { changedLinesIn, nextRequest, requestSchema } from "./web-guidance/review-request.ts";

const root = join(import.meta.dirname, "..");
const sentToBrowsers = [
  "web",
  "public",
  ":(glob)src/adapters/inbound/*.ts",
  "src/edge/auth.ts",
  "src/edge/guard.ts",
  "src/edge/oauth.ts",
  "src/edge/session.ts",
  "src/edge/video.ts",
  ":(exclude)src/adapters/inbound/messages.ts",
  ":(exclude)src/adapters/inbound/operation.ts",
  ":(exclude)src/adapters/inbound/screens.ts",
  ":(exclude)src/adapters/inbound/tools.ts",
  ":(exclude,glob)**/*.test.ts",
  ":(exclude,glob)**/*.stories.tsx",
  ":(exclude)web/screens/swipe/story-kit.ts",
  ":(exclude)web/screens/matches/fixture.ts",
  ":(exclude)web/routeTree.gen.ts",
  ":(exclude)web/tsconfig.json",
];

const git = (...args: Array<string>) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();

const { stop_hook_active: continuing } = parse(
  pipe(string(), parseJson(), object({ stop_hook_active: boolean() })),
  readFileSync(0, "utf8"),
);
const requestFile = resolve(root, git("rev-parse", "--git-path", "web-guidance-review.json"));
const previous = existsSync(requestFile)
  ? parse(pipe(string(), parseJson(), requestSchema), readFileSync(requestFile, "utf8"))
  : null;

const base = git("merge-base", "origin/main", "HEAD");
const tracked = git(
  "diff",
  "--unified=0",
  "--no-ext-diff",
  "--no-color",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  base,
  "--",
  ...sentToBrowsers,
);
const untracked = git("ls-files", "--others", "--exclude-standard", "--", ...sentToBrowsers)
  .split("\n")
  .filter(Boolean)
  .flatMap((file) =>
    readFileSync(join(root, file), "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => `${file}:+${line}`),
  );

const next = nextRequest([...changedLinesIn(tracked), ...untracked], previous, continuing);
if (next) {
  writeFileSync(requestFile, JSON.stringify(next.request));
  if (next.reason) {
    process.stdout.write(JSON.stringify({ decision: "block", reason: next.reason }));
  }
}
