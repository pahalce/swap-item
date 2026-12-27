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
const importedOnlyByCss = ["@fontsource/line-seed-jp", "tailwindcss"];

const config = {
  entry: [
    "cloudflare.config.ts!",
    "src/index.ts!",
    "web/client.tsx!",
    "web/router.tsx!",
    "web/routes/**/*.tsx!",
    "scripts/**/*.ts",
    "vitest.browser.config.ts",
    "vitest.domain.config.ts",
    "mutator.config.ts",
    ".storybook/*.ts",
  ],
  include: [...defaultIssueTypes, "cycles"],
  rules: { cycles: "error" },
  ignoreDependencies: importedOnlyByCss,
  ignoreIssues: { "web/routeTree.gen.ts": ["types"] },
  project: [
    "**/*.{js,cjs,mjs,ts,cts,mts,tsx}!",
    "!tests/**!",
    "!e2e/**!",
    "!.storybook/**!",
    "!**/*.stories.tsx!",
    "!web/screens/swipe/story-kit.ts!",
    "!web/screens/matches/fixture.ts!",
    "!web/styles-with-fonts.ts!",
  ],
} satisfies KnipConfig;

export default config;
