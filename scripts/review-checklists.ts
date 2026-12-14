// Print the review checklists that cover the files changed since a base revision.
//
//   node scripts/review-checklists.ts [base]     base defaults to origin/main
//
// The output is Markdown: the commit to diff against, then one section per checklist
// with the changed files it covers.
// Nothing is printed when no checklist applies, so callers can skip the review.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChecklist, selectChecklists } from "./review/checklists.ts";

const directory = "docs/review";
const base = process.argv[2] ?? "origin/main";

const git = (...args: Array<string>) => execFileSync("git", args, { encoding: "utf8" }).trim();

// Compare the working tree with the commit where this branch left the base, so the
// base's own later commits are not reviewed and uncommitted work is.
const origin = git("merge-base", base, "HEAD");
const changed = [
  // Deleted files have nothing to review.
  git("diff", "--name-only", "--diff-filter=d", origin),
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
  process.stdout.write(`比較元: ${origin}\n\n`);
}
for (const { path, name, files } of selected) {
  process.stdout.write(`## ${name}: ${path}\n\n${files.map((file) => `- ${file}`).join("\n")}\n\n`);
}
