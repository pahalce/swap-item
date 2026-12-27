import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

const OLD_GH = "echo 'gh pr edit --body'";
const NEW_GH = "echo 'gh pr edit --attach'";
const NODE_VERSION = "26.0.0";
const CURRENT_NODE = `echo v${NODE_VERSION}`;
const OLD_NODE = "echo v20.0.0";
const CURL_FROM_FAKE_SITES = `
site="$(mktemp -d)"
publish() {
  mkdir -p "$site/$2/bin"
  printf '#!/bin/sh\\necho pinned-%s\\n' "$1" > "$site/$2/bin/$1"
  chmod +x "$site/$2/bin/$1"
  tar -C "$site" -caf "$site/$3" "$2"
  (cd "$site" && sha256sum "$3") > "$site/$4"
}
arguments=()
for argument in "$@"; do
  if [[ "$argument" =~ ^https://github.com/cli/cli/releases/download/v([^/]+)/ ]]; then
    version="\${BASH_REMATCH[1]}"
    archive="gh_\${version}_linux_amd64.tar.gz"
    publish gh "\${archive%.tar.gz}" "$archive" "gh_\${version}_checksums.txt"
    case "\${GH_SITE:-}" in
      down) rm "$site/$archive" ;;
      tampered) printf '%064d  %s\\n' 0 "$archive" > "$site/gh_\${version}_checksums.txt" ;;
    esac
  elif [[ "$argument" =~ ^https://nodejs.org/dist/v([^/]+)/ ]]; then
    name="node-v\${BASH_REMATCH[1]}-linux-x64"
    publish node "$name" "$name.tar.xz" SHASUMS256.txt
  fi
  [[ "$argument" != https:* ]] || argument="file://$site/\${argument##*/}"
  arguments+=("$argument")
done
exec /usr/bin/curl "\${arguments[@]}"
`;

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prepare-shell-"));
  mkdirSync(join(root, "bin"));
  writeFileSync(join(root, ".node-version"), `${NODE_VERSION}\n`);
  command("curl", CURL_FROM_FAKE_SITES);
  command("uname", "echo x86_64");
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

function command(name: string, body: string) {
  const path = join(root, "bin", name);
  writeFileSync(path, `#!/bin/bash\n${body}\n`);
  chmodSync(path, 0o755);
}

function startSession(environment: Record<string, string> = {}) {
  const envFile = join(root, "env");
  const env = {
    PATH: `${join(root, "bin")}:/usr/bin:/bin`,
    HOME: root,
    CLAUDE_PROJECT_DIR: root,
    CLAUDE_ENV_FILE: envFile,
    CLAUDE_CODE_REMOTE: "true",
    ...environment,
  };
  const { status } = spawnSync("bash", [resolve("scripts/prepare-shell.sh")], { env });
  const run = (tool: string) =>
    execFileSync("bash", ["-c", `. "$CLAUDE_ENV_FILE"; ${tool}`], { env, encoding: "utf8" }).trim();
  return { status, gh: run("gh"), node: run("node") };
}

it.each([
  { nodeState: "合っている", node: CURRENT_NODE, usedNode: `v${NODE_VERSION}` },
  { nodeState: "古い", node: OLD_NODE, usedNode: "pinned-node" },
])(
  "クラウドのghが添付に対応せず、Node.jsの版が$nodeState 時、固定した版のghを使うこと",
  ({ node, usedNode }) => {
    command("gh", OLD_GH);
    command("node", node);

    const session = startSession();

    expect(session).toMatchObject({ status: 0, gh: "pinned-gh", node: usedNode });
  },
);

it("クラウドのghが添付に対応している時、そのghを使い続けること", () => {
  command("gh", NEW_GH);
  command("node", OLD_NODE);

  const session = startSession();

  expect(session).toMatchObject({ status: 0, gh: "gh pr edit --attach", node: "pinned-node" });
});

it.each([
  { failure: "ダウンロードに失敗した", environment: { GH_SITE: "down" } },
  { failure: "チェックサムが合わない", environment: { GH_SITE: "tampered" } },
])("ghの$failure 時、元のghのままNode.jsを用意してセッションを始めること", ({ environment }) => {
  command("gh", OLD_GH);
  command("node", OLD_NODE);

  const session = startSession(environment);

  expect(session).toMatchObject({ status: 0, gh: "gh pr edit --body", node: "pinned-node" });
});

it("手元のセッションの時、道具を用意しないこと", () => {
  command("gh", OLD_GH);
  command("node", OLD_NODE);

  const session = startSession({ CLAUDE_CODE_REMOTE: "" });

  expect(session).toMatchObject({ status: 0, gh: "gh pr edit --body", node: "v20.0.0" });
  expect(existsSync(join(root, ".cache"))).toBe(false);
});
