import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, parseJson, pipe, string } from "valibot";
import { findingsIn, nextStop, nothingTold, toldSchema } from "./mutation/findings.ts";
import type { Inspection } from "./mutation/findings.ts";

const root = join(import.meta.dirname, "..");
const output = join(root, ".mutator");
const toldFile = join(output, "told.json");
const domainFiles = "src/modules/*/domain.ts";

const git = (...args: Array<string>) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function inspect(base: string): Inspection {
  const { status, stdout, stderr } = spawnSync(
    join(root, "node_modules/.bin/mutator"),
    ["--since", base, "--reporter", "json"],
    { cwd: root, encoding: "utf8" },
  );
  return status === 0
    ? {
        status: "completed",
        findings: findingsIn(readFileSync(join(output, "report/mutation.json"), "utf8")),
      }
    : { status: "failed", output: `${stdout}${stderr}` };
}

const base = git("merge-base", "origin/main", "HEAD");
const changed =
  git("diff", "--name-only", "--diff-filter=d", base, "--", domainFiles) ||
  git("ls-files", "--others", "--exclude-standard", "--", domainFiles);

if (changed) {
  const told = existsSync(toldFile)
    ? parse(pipe(string(), parseJson(), toldSchema), readFileSync(toldFile, "utf8"))
    : nothingTold;
  const next = nextStop(inspect(base), told);
  mkdirSync(output, { recursive: true });
  writeFileSync(toldFile, JSON.stringify(next.told));
  if (next.reason) {
    process.stdout.write(JSON.stringify({ decision: "block", reason: next.reason }));
  }
}
