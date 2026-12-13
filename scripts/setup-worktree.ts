// worktreeを作成した直後に実行する。何度実行しても安全。
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// gitignoreされたローカル専用ファイルのうち、メインworktreeから引き継ぐもの
const LOCAL_FILES = [".dev.vars", ".env"];

const git = (...args: Array<string>) => execFileSync("git", args, { encoding: "utf8" }).trim();
const run = (...args: Array<string>) => execFileSync("vp", args, { stdio: "inherit" });

const mainWorktree = git("worktree", "list", "--porcelain")
  .split("\n")[0]
  ?.replace(/^worktree /u, "");
const currentWorktree = git("rev-parse", "--show-toplevel");

if (mainWorktree !== undefined && mainWorktree !== currentWorktree) {
  for (const file of LOCAL_FILES) {
    const source = join(mainWorktree, file);
    const target = join(currentWorktree, file);
    if (existsSync(source) && !existsSync(target)) {
      copyFileSync(source, target);
      process.stdout.write(`Copied ${file} from the main worktree\n`);
    }
  }
}

run("install");
run("run", "db:migrate:local");
