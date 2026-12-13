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
    // Oxlint reads env and ignorePatterns only from the root lint config.
    env: { ...cloudflare.env, worker: true },
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "dist/**",
      ".cloudflare/**",
      ".wrangler/**",
      "migrations/**",
    ],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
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
  build: {
    minify: true,
  },
});
