import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { array, parse, string } from "valibot";
import { findingsIn, stopReason } from "./mutation/findings.ts";
import type { Finding } from "./mutation/findings.ts";

const root = join(import.meta.dirname, "..");
const output = join(root, ".mutator");
const reportedFile = join(output, "reported.json");
const domainFiles = "src/modules/*/domain.ts";

const git = (...args: Array<string>) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function inspect(base: string): Array<Finding> {
  const { status, stdout, stderr } = spawnSync(
    join(root, "node_modules/.bin/mutator"),
    ["--since", base, "--reporter", "json"],
    { cwd: root, encoding: "utf8" },
  );
  return status === 0
    ? findingsIn(readFileSync(join(output, "report/mutation.json"), "utf8"))
    : [
        {
          id: "実行失敗",
          text: `mutation testを実行できません\n${stdout}${stderr}`.slice(0, 2000),
        },
      ];
}

const base = git("merge-base", "origin/main", "HEAD");
const changed =
  git("diff", "--name-only", "--diff-filter=d", base, "--", domainFiles) ||
  git("ls-files", "--others", "--exclude-standard", "--", domainFiles);

if (changed) {
  const reported = existsSync(reportedFile)
    ? parse(array(string()), JSON.parse(readFileSync(reportedFile, "utf8")))
    : [];
  const findings = inspect(base);
  mkdirSync(output, { recursive: true });
  writeFileSync(reportedFile, JSON.stringify(findings.map(({ id }) => id)));
  const reason = stopReason(findings, reported);
  if (reason) {
    process.stdout.write(JSON.stringify({ decision: "block", reason }));
  }
}
