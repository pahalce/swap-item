import type { KnipConfig } from "knip";

const config = {
  // The worker entry is reached through cloudflare.config.ts; `!` keeps it in
  // production analysis.
  entry: [
    "cloudflare.config.ts!",
    "src/index.ts!",
    "web/swipe/main.tsx!",
    "web/match/main.ts!",
    "scripts/**/*.ts",
    "vitest.browser.config.ts",
    ".storybook/*.ts",
  ],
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
    "subpaths",
    "enumMembers",
    "namespaceMembers",
    "duplicates",
    "catalog",
    "catalogReferences",
    "cycles",
  ],
  // Imported by web/fonts.css, which Knip does not read.
  ignoreDependencies: ["@fontsource/line-seed-jp"],
  // Test helpers only matter outside production analysis.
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
