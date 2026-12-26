import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare as cloudflarePlugin } from "@cloudflare/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";

const neverAsDataUrl = 0;
const fixedNamesWrittenIntoWorkerPages = {
  entryFileNames: "app/[name].js",
  chunkFileNames: "app/[name]-[hash].js",
  assetFileNames: ({ names }: { names: ReadonlyArray<string> }) =>
    names.some((name) => name.endsWith(".css"))
      ? "app/[name][extname]"
      : "app/[name]-[hash][extname]",
};
const workersLeavingRoomForOtherWorktrees = 2;
const testsRunInNode = Boolean(process.env.VITEST);

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["migrations/**"],
  },
  lint: {
    extends: [cloudflare],
    env: { ...cloudflare.env, worker: true },
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      "./lint/review-rules.ts",
    ],
    rules: {
      "review/no-comments": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    overrides: [
      ...[
        { files: ["src/modules/**"], allow: [] },
        { files: ["src/modules/*/application.ts"], allow: ["!./ports.ts"] },
        { files: ["src/modules/discovery/domain.ts"], allow: ["!./stop-words.ts"] },
        {
          files: ["src/modules/**/*.test.ts"],
          allow: ["!./ports.ts", "!./application.ts", "!vite-plus/test"],
        },
      ].map(({ files, allow }) => ({
        files,
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["*", "!valibot", "!./domain.ts", "!../*/domain.ts", ...allow],
                  message:
                    "Core modules may import Valibot, domain definitions and their own application ports only.",
                },
              ],
            },
          ] satisfies ["error", { patterns: Array<{ group: Array<string>; message: string }> }],
        },
      })),
      {
        files: ["src/**"],
        rules: {
          "review/no-optional-nullable": "error",
          "review/no-error-object": "error",
          "review/no-type-assertion": "error",
        },
      },
      {
        files: ["src/modules/**", "src/adapters/outbound/**"],
        rules: {
          "no-restricted-globals": [
            "error",
            { name: "crypto", message: "Take hash, generateKey or newId as an argument." },
          ],
          "no-restricted-properties": [
            "error",
            { object: "Date", property: "now", message: "Take `now` as an argument." },
            {
              object: "Math",
              property: "random",
              message: "Take the random source as an argument.",
            },
          ],
        },
      },
      {
        files: ["src/modules/**"],
        rules: { "review/no-user-text": "error" },
      },
      {
        files: ["src/modules/*/domain.ts"],
        rules: { "review/no-async-domain": "error" },
      },
      {
        files: ["src/**/*.test.ts"],
        rules: {
          "review/no-user-text": "off",
        },
      },
      {
        files: ["src/modules/*/stop-words.ts"],
        rules: { "review/no-user-text": "off" },
      },
      {
        files: ["src/edge/worker-context.ts"],
        rules: {
          "review/no-type-assertion": "off",
          "typescript/no-unsafe-type-assertion": "off",
        },
      },
      {
        files: ["tests/d1-client.ts"],
        rules: { "typescript/no-unsafe-assignment": "off" },
      },
      {
        files: ["src/adapters/inbound/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                "**/outbound/**",
                "**/composition.ts",
                "**/index.ts",
                "drizzle-orm",
                "drizzle-orm/**",
              ],
            },
          ],
        },
      },
      {
        files: ["src/adapters/outbound/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: ["**/inbound/**", "**/composition.ts", "**/index.ts", "**/application.ts"],
            },
          ],
        },
      },
      {
        files: ["src/**"],
        rules: { "no-console": ["error", { allow: ["error", "warn"] }] },
      },
      {
        files: ["web/**/*.stories.tsx"],
        rules: { "typescript/unbound-method": "off" },
      },
      {
        files: ["e2e/**"],
        rules: { "react-hooks/rules-of-hooks": "off", "no-empty-pattern": "off" },
      },
      {
        files: ["cloudflare.config.ts"],
        rules: { "import/no-namespace": "off" },
      },
    ],
  },
  run: {
    tasks: {
      "test:cached": "vp test",
      "knip:cached": "knip",
      "test:stories:cached": "vp test run --config vitest.browser.config.ts",
      "typecheck:cached": ["cf workers types", "tsc", "tsc -p scripts", "tsc -p web", "tsc -p e2e"],
    },
  },
  plugins: lazyPlugins(() => (testsRunInNode ? [] : [cloudflarePlugin()])) ?? [],
  test: {
    include: ["{src,web,lint,scripts}/**/*.test.ts"],
    isolate: false,
    maxWorkers: workersLeavingRoomForOtherWorktrees,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    alias: {
      "cloudflare:workers": new URL("tests/cloudflare-workers.ts", import.meta.url).pathname,
    },
    server: { deps: { inline: ["@cloudflare/workers-oauth-provider"] } },
  },
  build: {
    minify: true,
  },
  environments: {
    client: {
      build: {
        assetsInlineLimit: neverAsDataUrl,
        rolldownOptions: {
          input: {
            swipe: "web/swipe/main.tsx",
            match: "web/match/main.ts",
            fonts: "web/fonts.css",
          },
          output: fixedNamesWrittenIntoWorkerPages,
        },
      },
    },
  },
});
