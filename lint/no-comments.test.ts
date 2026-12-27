import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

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

const root = join(import.meta.dirname, "..");
const git = (directory: string, ...args: Array<string>) =>
  execFileSync("git", args, { cwd: directory, encoding: "utf8" }).split("\n").filter(Boolean);

function commentsIn(directory: string, files: Array<string>, comment: RegExp) {
  const deleted = new Set(git(directory, "ls-files", "--deleted"));
  return git(directory, "ls-files", "--cached", "--others", "--exclude-standard", "--", ...files)
    .filter((file) => !deleted.has(file))
    .flatMap((file) =>
      readFileSync(join(directory, file), "utf8")
        .split("\n")
        .flatMap((line, index) => (comment.test(line) ? [`${file}:${index + 1}: ${line}`] : [])),
    );
}

function emptyRepository() {
  const directory = mkdtempSync(join(tmpdir(), "no-comments-"));
  for (const name of git(root, "rev-parse", "--local-env-vars")) {
    vi.stubEnv(name, undefined);
  }
  onTestFinished(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true });
  });
  git(directory, "init");
  return directory;
}

describe("コメントの禁止", () => {
  it.each(patterns)("$kind を書いた時、コメントを含まないこと", ({ files, comment }) => {
    const found = commentsIn(root, files, comment);

    expect(found).toEqual([]);
  });

  it("gitで管理するファイルを消し、まだ `git add` していない時、残りのファイルのコメントを見つけること", () => {
    const directory = emptyRepository();
    writeFileSync(join(directory, "deleted.sh"), "# 消したファイル\n");
    writeFileSync(join(directory, "kept.sh"), "# 残したファイル\n");
    git(directory, "add", ".");
    rmSync(join(directory, "deleted.sh"));

    const found = commentsIn(directory, ["*.sh"], /^#/u);

    expect(found).toEqual(["kept.sh:1: # 残したファイル"]);
  });
});
