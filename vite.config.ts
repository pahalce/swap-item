import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare as cloudflarePlugin } from "@cloudflare/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["migrations/**"],
  },
  lint: {
    extends: [cloudflare],
    // Oxlint reads env only from the root lint config.
    env: { ...cloudflare.env, worker: true },
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      // Review checklist items (docs/review) that a linter can decide.
      "./lint/review-rules.ts",
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    overrides: [
      ...[
        { files: ["src/modules/**"], allow: [] },
        { files: ["src/modules/*/application.ts"], allow: ["!./ports.ts"] },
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
        // D5, A1, P1: one shape per field, failures as Result, types earned by parsing.
        files: ["src/**"],
        rules: {
          "review/no-optional-nullable": "error",
          "review/no-error-object": "error",
          "review/no-type-assertion": "error",
        },
      },
      {
        // D3, A5, P3: the composition root supplies time, randomness and hashing.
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
        // D4: modules return codes and facts; adapters/inbound/messages.ts words them.
        files: ["src/modules/**"],
        rules: { "review/no-user-text": "error" },
      },
      {
        files: ["src/modules/*/domain.ts"],
        rules: { "review/no-async-domain": "error" },
      },
      {
        // Tests state their own inputs and expectations, in Japanese where the data is.
        files: ["src/**/*.test.ts"],
        rules: {
          "review/no-user-text": "off",
        },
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
        // Workers send console output to Workers Logs, so error and warn
        // calls are the logging mechanism here.
        files: ["src/**"],
        rules: { "no-console": ["error", { allow: ["error", "warn"] }] },
      },
      {
        // Assertions name a mock method without calling it.
        files: ["web/**/*.stories.tsx"],
        rules: { "typescript/unbound-method": "off" },
      },
      {
        // Playwright fixtures receive a function called `use`; it is not a React hook.
        files: ["e2e/**"],
        rules: { "react-hooks/rules-of-hooks": "off" },
      },
      {
        // `cf/config` takes the worker entrypoint as a module namespace
        // (`import * as … with { type: "cf-worker" }`).
        files: ["cloudflare.config.ts"],
        rules: { "import/no-namespace": "off" },
      },
    ],
  },
  // lazyPlugins returns undefined when plugins are skipped; exactOptionalPropertyTypes
  // rejects an explicit undefined, so fall back to an empty list.
  // Tests run in Node with Miniflare (tests/d1.ts), so the Workers runtime plugin stays out of Vitest.
  plugins: lazyPlugins(() => (process.env.VITEST ? [] : [cloudflarePlugin()])) ?? [],
  test: {
    // Stories run in browsers (vitest.browser.config.ts) and e2e/ in Playwright.
    include: ["{src,web,lint,scripts}/**/*.test.ts"],
    // テストファイルごとにプロセスを作り直さず、起動と読み込みの時間を省く。
    // 同じプロセスで続けて動くため、偽の時刻やモックは各テストの後に必ず戻す。
    isolate: false,
    // The OAuth library imports a module only Workers have.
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
        // A policy of the page allows fonts from this origin only, not as data URLs.
        assetsInlineLimit: 0,
        // The Worker writes the page, so the names must be known without a manifest.
        // Workers static assets revalidate by ETag, so a fixed name never goes stale.
        rolldownOptions: {
          input: {
            swipe: "web/swipe/main.tsx",
            match: "web/match/main.ts",
            fonts: "web/fonts.css",
          },
          output: {
            entryFileNames: "app/[name].js",
            chunkFileNames: "app/[name]-[hash].js",
            assetFileNames: "app/[name][extname]",
          },
        },
      },
    },
  },
});
