import type { KnipConfig } from "knip";

const config = {
  // The worker entry is reached through cloudflare.config.ts; `!` keeps it in
  // production analysis.
  entry: ["cloudflare.config.ts!", "src/index.ts!"],
  // Knip replaces its default issue set when `include` is present, so keep the
  // defaults explicit when adding cycle detection.
  include: [
    "files",
    "dependencies",
    "devDependencies",
    "optionalPeerDependencies",
    "unlisted",
    "binaries",
    "unresolved",
    "exports",
    "types",
    "enumMembers",
    "namespaceMembers",
    "duplicates",
    "catalog",
    "catalogReferences",
    "cycles",
  ],
  project: ["**/*.{js,cjs,mjs,ts,cts,mts,tsx}!"],
  rules: {
    cycles: "warn",
  },
} satisfies KnipConfig;

export default config;
