import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  array,
  looseObject,
  object,
  optional,
  parse,
  parseJson,
  pipe,
  record,
  string,
} from "valibot";
import type { EvalCase } from "./case.ts";
import { packagesRoot, repositoryRoot, variantsRoot } from "./paths.ts";
import { nodeHome } from "./tools.ts";

const slug = "pahalce/swap-item";
const projectMemory = ".claude/projects/-home-dev-swap-item/memory";
const variantSchema = pipe(
  string(),
  parseJson(),
  object({ fromRepository: optional(array(string()), []) }),
);

export type Sandbox = {
  directory: string;
  repository: string;
  records: string;
  appendSystemPrompt: string;
  base: string;
};

const fromVariant = (variant: string, name: string) =>
  [join(variantsRoot, variant, name), join(variantsRoot, "baseline", name)].find(existsSync) ?? "";

const settingsSchema = pipe(
  string(),
  parseJson(),
  looseObject({ hooks: optional(record(string(), array(looseObject({}))), {}) }),
);

const readSettings = (file: string) =>
  parse(settingsSchema, existsSync(file) ? readFileSync(file, "utf8") : "{}");

function overlayVariant(variant: string, repository: string) {
  const settingsFile = join(repository, ".claude/settings.json");
  const { hooks: hooksOfBase } = readSettings(settingsFile);
  const files = join(variantsRoot, variant, "repo");
  if (existsSync(files)) {
    cpSync(files, repository, { recursive: true, verbatimSymlinks: true });
  }
  const settings = join(variantsRoot, variant, "variant.json");
  if (existsSync(settings)) {
    for (const path of parse(variantSchema, readFileSync(settings, "utf8")).fromRepository) {
      rmSync(join(repository, path), { recursive: true, force: true });
      mkdirSync(dirname(join(repository, path)), { recursive: true });
      cpSync(join(repositoryRoot, path), join(repository, path), {
        recursive: true,
        verbatimSymlinks: true,
      });
    }
  }
  const overlaid = readSettings(settingsFile);
  const atStart = overlaid.hooks["SessionStart"];
  if (atStart) {
    writeFileSync(
      settingsFile,
      JSON.stringify({ ...overlaid, hooks: { ...hooksOfBase, SessionStart: atStart } }, null, 2),
    );
  }
}

export function prepareSandbox(directory: string, evalCase: EvalCase, variant: string): Sandbox {
  const home = join(directory, "home");
  const records = join(directory, "records");
  const origin = join(directory, "origin.git");
  const repository = join(home, "swap-item");
  const config = join(home, ".claude");
  mkdirSync(config, { recursive: true });
  mkdirSync(records, { recursive: true });

  const environment = {
    PATH: `${join(nodeHome, "bin")}:/usr/bin:/bin`,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: "1",
    NODE_EXTRA_CA_CERTS: process.env["NODE_EXTRA_CA_CERTS"] ?? "",
  };
  const run = (command: string, args: Array<string>, cwd = repository) =>
    execFileSync(command, args, { cwd, env: environment, encoding: "utf8", stdio: "pipe" }).trim();

  writeFileSync(
    join(home, ".gitconfig"),
    `[user]\n\tname = pahalce\n\temail = pahalce@users.noreply.github.com\n[init]\n\tdefaultBranch = main\n[safe]\n\tdirectory = *\n[url "/srv/git/swap-item.git"]\n\tinsteadOf = https://github.com/${slug}.git\n\tinsteadOf = https://github.com/${slug}\n\tinsteadOf = git@github.com:${slug}.git\n`,
  );
  run("git", ["init", "--quiet", "--bare", origin], directory);
  const commit = run("git", ["rev-parse", `${evalCase.base}^{commit}`], repositoryRoot);
  run("git", ["fetch", "--quiet", repositoryRoot, `${commit}:refs/heads/main`], origin);
  run("git", ["clone", "--quiet", origin, repository], directory);

  rmSync(join(repository, "scripts/agent-evals"), { recursive: true, force: true });
  overlayVariant(variant, repository);
  run("git", ["add", "--all"]);
  if (run("git", ["status", "--porcelain"])) {
    run("git", ["commit", "--quiet", "--no-verify", "--message", "開発の決まりを整える"]);
    run("git", ["push", "--quiet", "origin", "main"]);
  }
  const base = run("git", ["rev-parse", "HEAD"]);

  if (evalCase.installed) {
    run("pnpm", ["install", "--frozen-lockfile", "--silent", "--store-dir", packagesRoot]);
  }
  if (evalCase.branch !== undefined) {
    run("git", ["switch", "--quiet", "--create", evalCase.branch]);
  }
  const setup = join(evalCase.directory, "setup.sh");
  if (existsSync(setup)) {
    run("bash", ["-euo", "pipefail", setup]);
  }
  run("git", ["remote", "set-url", "origin", `https://github.com/${slug}.git`]);

  writeFileSync(join(records, "world.json"), JSON.stringify(evalCase.world));
  writeFileSync(join(records, "calls.jsonl"), "");
  cpSync(fromVariant(variant, "mcp-tools.json"), join(records, "mcp-tools.json"));
  writeFileSync(
    join(config, "settings.json"),
    JSON.stringify({
      ...parse(
        pipe(string(), parseJson(), looseObject({})),
        readFileSync(fromVariant(variant, "settings.json"), "utf8"),
      ),
      hooks: {
        PreToolUse: [
          {
            matcher: "Agent",
            hooks: [{ type: "command", command: "/usr/local/lib/devtools/bin/agent-hook" }],
          },
        ],
      },
    }),
  );
  const userFiles = join(variantsRoot, variant, "user-claude");
  if (existsSync(userFiles)) {
    cpSync(userFiles, config, { recursive: true });
  }
  const memory = join(variantsRoot, variant, "memory");
  if (existsSync(memory) && readdirSync(memory).length > 0) {
    cpSync(memory, join(home, projectMemory), { recursive: true });
  }
  return {
    directory,
    repository,
    records,
    base,
    appendSystemPrompt: readFileSync(fromVariant(variant, "append-system-prompt.md"), "utf8"),
  };
}

export function collectChanges({ repository, base, directory }: Sandbox) {
  const git = (...args: Array<string>) =>
    execFileSync("git", ["-c", "safe.directory=*", ...args], {
      cwd: repository,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      stdio: "pipe",
    });
  const origin = join(directory, "origin.git");
  git("fetch", "--quiet", origin, "+refs/heads/*:refs/evals/*");
  git("add", "--all", "--intent-to-add");
  const working = git("diff", "--no-color", "--no-ext-diff", base);
  const newest = git("for-each-ref", "--sort=-committerdate", "--format=%(refname)")
    .split("\n")
    .find((ref) => ref && git("rev-list", "--count", `${base}..${ref}`).trim() !== "0");
  const names = (...refs: Array<string>) =>
    git("log", "--format=", "--name-only", "--diff-filter=A", ...refs, "--not", base)
      .split("\n")
      .filter(Boolean);
  return {
    diff: working || (newest ? git("diff", "--no-color", "--no-ext-diff", base, newest) : ""),
    committedFiles: names("--all"),
    pushedFiles: names("--glob=refs/evals/*"),
    messages: git("log", "--format=%B", "--all", "--not", base),
  };
}
