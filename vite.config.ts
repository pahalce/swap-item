import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare as cloudflarePlugin } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";

const neverAsDataUrl = 0;
const immutable = "app/hashed/[name]-[hash]";
const fileNames = {
  entryFileNames: `${immutable}.js`,
  chunkFileNames: `${immutable}.js`,
  assetFileNames: `${immutable}[extname]`,
};
const workerBuild = {
  assetsInlineLimit: neverAsDataUrl,
  rolldownOptions: { output: { assetFileNames: fileNames.assetFileNames } },
};
const workersLeavingRoomForOtherWorktrees = 2;
const testsRunInNode = Boolean(process.env.VITEST);

const frameworkFreeScreens = {
  group: ["@tanstack/*", "**/routes/**", "**/router*"],
  message: "Screens must move to another framework unchanged. Use web/ui/navigation.tsx.",
};
const titleReadingTextAsKey = String.raw`\$[$\p{ID_Continue}.]*[\p{ID_Continue}&&[:^ascii:]]`;
const wrappedUiSdk = { group: ["@ui-sdk/*"], message: "Wrap the UI SDK in web/ui." };

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["migrations/**", "web/routeTree.gen.ts"],
  },
  lint: {
    ignorePatterns: ["web/routeTree.gen.ts"],
    extends: [cloudflare],
    env: { ...cloudflare.env, worker: true },
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      "@tanstack/eslint-plugin-router",
      "./lint/review-rules.ts",
    ],
    rules: {
      "@tanstack/router/create-route-property-order": "error",
      "@tanstack/router/route-param-names": "error",
      "@tanstack/router/no-unselected-router-state": "error",
      "review/no-comments": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    overrides: [
      {
        files: ["**/*.test.ts"],
        rules: {
          "vitest/valid-title": [
            "error",
            {
              mustNotMatch: [
                titleReadingTextAsKey,
                "Put a space after $key. Vitest reads the letters that follow as part of the key and prints undefined.",
              ],
            },
          ],
        },
      },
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
                "**/app.ts",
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
              patterns: [
                "**/inbound/**",
                "**/composition.ts",
                "**/index.ts",
                "**/app.ts",
                "**/application.ts",
              ],
            },
          ],
        },
      },
      {
        files: ["src/**"],
        rules: { "no-console": ["error", { allow: ["error", "warn"] }] },
      },
      ...[
        { files: ["web/ui/**"], patterns: [frameworkFreeScreens] },
        { files: ["web/screens/**"], patterns: [frameworkFreeScreens, wrappedUiSdk] },
        { files: ["web/routes/**", "web/*.ts", "web/*.tsx"], patterns: [wrappedUiSdk] },
      ].map(({ files, patterns }) => ({
        files,
        rules: {
          "no-restricted-imports": ["error", { patterns }] satisfies [
            "error",
            { patterns: Array<{ group: Array<string>; message: string }> },
          ],
        },
      })),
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
  plugins:
    lazyPlugins(() =>
      testsRunInNode
        ? []
        : [
            cloudflarePlugin({ viteEnvironment: { name: "ssr" } }),
            tailwindcss(),
            tanstackStart({ srcDirectory: "web" }),
            react(),
          ],
    ) ?? [],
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
        rolldownOptions: { output: fileNames },
      },
    },
    ssr: { build: workerBuild },
  },
});
