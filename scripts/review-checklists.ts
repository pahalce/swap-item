import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChecklist, selectChecklists } from "./review/checklists.ts";

const directory = "docs/review";
const base = process.argv[2] ?? "origin/main";

const git = (...args: Array<string>) => execFileSync("git", args, { encoding: "utf8" }).trim();

const branchPoint = git("merge-base", base, "HEAD");
const exceptDeleted = "--diff-filter=d";
const changed = [
  git("diff", "--name-only", exceptDeleted, branchPoint),
  git("ls-files", "--others", "--exclude-standard"),
]
  .flatMap((list) => list.split("\n"))
  .filter(Boolean);

const checklists = readdirSync(directory)
  .filter((file) => file.endsWith(".md"))
  .toSorted()
  .flatMap((file) => {
    const path = join(directory, file);
    return parseChecklist(path, readFileSync(path, "utf8")) ?? [];
  });

const selected = selectChecklists(checklists, changed);
if (selected.length) {
  process.stdout.write(`比較元: ${branchPoint}\n\n`);
}
for (const { path, name, files } of selected) {
  process.stdout.write(`## ${name}: ${path}\n\n${files.map((file) => `- ${file}`).join("\n")}\n\n`);
}
