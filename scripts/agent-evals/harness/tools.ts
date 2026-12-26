import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { evalsRoot, nodesRoot, repositoryRoot, toolsRoot } from "./paths.ts";

const ghVersion = "2.105.0";

const shell = (command: string, ...args: Array<string>) =>
  execFileSync("bash", ["-euo", "pipefail", "-c", command, "bash", ...args], { stdio: "inherit" });

const nodeVersion = readFileSync(join(repositoryRoot, ".node-version"), "utf8").trim();

export const nodeHome = join(nodesRoot, `node-v${nodeVersion}-linux-x64`);

const wrapper = (script: string) =>
  `#!/bin/sh\nfor node in /run/node/bin/node /opt/node22/bin/node; do\n  if [ -x "$node" ]; then\n    exec "$node" --disable-warning=ExperimentalWarning /usr/local/lib/devtools/stubs/${script} "$@"\n  fi\ndone\n`;

export function installTools() {
  if (!existsSync(nodeHome)) {
    shell(
      `curl -sSfL "https://nodejs.org/dist/v$1/node-v$1-linux-x64.tar.xz" | tar xJ -C "$2"
       PATH="$3/bin:$PATH" npm install --global --silent pnpm@12.29.0`,
      nodeVersion,
      nodesRoot,
      nodeHome,
    );
  }
  const realGh = join(toolsRoot, "real-gh");
  if (!existsSync(realGh)) {
    shell(
      `curl -sSfL "https://github.com/cli/cli/releases/download/v$1/gh_$1_linux_amd64.tar.gz" |
       tar xzO "gh_$1_linux_amd64/bin/gh" > "$2"`,
      ghVersion,
      realGh,
    );
    chmodSync(realGh, 0o755);
  }
  if (!existsSync("/usr/bin/zsh")) {
    shell("apt-get install -y zsh > /dev/null");
  }
  const binaries = join(toolsRoot, "bin");
  mkdirSync(binaries, { recursive: true });
  for (const name of ["gh", "claude", "agent-hook", "t3-server"]) {
    writeFileSync(join(binaries, name), wrapper(`${name}.ts`), { mode: 0o755 });
  }
  rmSync(join(toolsRoot, "stubs"), { recursive: true, force: true });
  cpSync(join(evalsRoot, "stubs"), join(toolsRoot, "stubs"), { recursive: true });
  cpSync(join(repositoryRoot, "node_modules/valibot"), join(toolsRoot, "node_modules/valibot"), {
    recursive: true,
    dereference: true,
  });
  copyFileSync(join(import.meta.dirname, "inside.ts"), join(toolsRoot, "inside.ts"));
  const authorities = process.env["SSL_CERT_FILE"] ?? "/etc/ssl/certs/ca-certificates.crt";
  copyFileSync(authorities, join(toolsRoot, "ca-bundle.crt"));
}
