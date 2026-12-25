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
          "review/no-error-object": "off",
          "no-restricted-globals": "off",
          "no-restricted-properties": "off",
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
  // The Worker renders the pages. The browser loads this one script on the proposal page,
  // under a fixed name because the Worker's bundle cannot see the client's manifest.
  environments: {
    client: {
      build: {
        rollupOptions: {
          input: { proposals: "client/proposals.ts" },
          output: { entryFileNames: "assets/[name].js" },
        },
      },
    },
  },
});
