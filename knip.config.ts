import type { KnipConfig } from "knip";

const config = {
  // The worker entry is reached through cloudflare.config.ts; `!` keeps it in
  // production analysis.
  // The app in web/ is reached through index.html, which vite.config.ts builds.
  entry: ["cloudflare.config.ts!", "src/index.ts!", "web/src/main.tsx!", "scripts/**/*.ts"],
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
  // Test helpers only matter outside production analysis.
  project: ["**/*.{js,cjs,mjs,ts,cts,mts,tsx}!", "!tests/**!", "!web/src/testing/**!"],
  rules: {
    cycles: "warn",
  },
} satisfies KnipConfig;

export default config;
