import type { KnipConfig } from "knip";

const defaultIssueTypes = [
  "files",
  "dependencies",
  "devDependencies",
  "optionalPeerDependencies",
  "unlisted",
  "binaries",
  "unresolved",
  "exports",
  "types",
  "subpaths",
  "enumMembers",
  "namespaceMembers",
  "duplicates",
  "catalog",
  "catalogReferences",
] as const;
const importedOnlyByCss = ["@fontsource/line-seed-jp"];

const config = {
  entry: [
    "cloudflare.config.ts!",
    "src/index.ts!",
    "web/swipe/main.tsx!",
    "web/match/main.ts!",
    "scripts/**/*.ts",
    "vitest.browser.config.ts",
    "vitest.domain.config.ts",
    "mutator.config.ts",
    ".storybook/*.ts",
  ],
  include: [...defaultIssueTypes, "cycles"],
  ignoreDependencies: importedOnlyByCss,
  project: [
    "**/*.{js,cjs,mjs,ts,cts,mts,tsx}!",
    "!tests/**!",
    "!e2e/**!",
    "!.storybook/**!",
    "!**/*.stories.tsx!",
    "!web/swipe/story-kit.ts!",
  ],
} satisfies KnipConfig;

export default config;
