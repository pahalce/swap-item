import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const evalsRoot = join(import.meta.dirname, "..");
export const repositoryRoot = join(evalsRoot, "../..");
export const casesRoot = join(evalsRoot, "cases");
export const variantsRoot = join(evalsRoot, "variants");
const cacheRoot = process.env["AGENT_EVALS_HOME"] ?? "/var/tmp/swap-item-agent-evals";
export const runsRoot = join(cacheRoot, "runs");
export const toolsRoot = join(cacheRoot, "tools");
export const nodesRoot = join(cacheRoot, "nodes");
export const packagesRoot = join(cacheRoot, "packages");

for (const directory of [runsRoot, toolsRoot, nodesRoot]) {
  mkdirSync(directory, { recursive: true });
}
