import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";

const patterns = [
  {
    kind: "YAML・シェル・gitignore",
    files: ["*.yml", "*.yaml", "*.sh", ".gitignore", ".vite-hooks/*", ":!pnpm-lock.yaml"],
    comment: /^\s*#(?!!)|(?<!@[0-9a-f]{40})\s#\s/u,
  },
  { kind: "CSS", files: ["*.css"], comment: /\/\*/u },
  { kind: "SQL", files: ["*.sql"], comment: /--(?!> statement-breakpoint)|\/\*/u },
  {
    kind: "TypeScriptのlint抑制",
    files: ["*.ts", "*.tsx", ":!web/routeTree.gen.ts"],
    comment: /\/[/*]\s*(?:oxlint|eslint)-(?:disable|enable)/u,
  },
];

const commentsIn = (files: Array<string>, comment: RegExp) =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", ...files], {
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)
    .flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) => (comment.test(line) ? [`${file}:${index + 1}: ${line}`] : [])),
    );

describe("コメントの禁止", () => {
  it.each(patterns)("$kind を書いた時、コメントを含まないこと", ({ files, comment }) => {
    const found = commentsIn(files, comment);

    expect(found).toEqual([]);
  });
});
