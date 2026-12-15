import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare as cloudflarePlugin } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import { noncePlaceholder } from "./src/edge/shell.ts";

// Browsers the UI tests run in: `BROWSERS=chromium,firefox,webkit vp test --project web-ui`.
// A machine with one browser installed runs that one; CI runs all three.
const requested = new Set(
  (process.env.BROWSERS ?? "chromium").split(",").map((name) => name.trim()),
);
const browsers = (["chromium", "firefox", "webkit"] as const).filter((name) => requested.has(name));
// Set to a Chromium binary when the one Playwright expects is not installed.
const chromiumPath = process.env.CHROMIUM_PATH;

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
      // The app in web/ (docs/architecture.md, "画面"). Dependencies point one way:
      // app → features → domain / data → shared. A feature never reaches into another.
      ...[
        {
          // Core of a feature: views and pure functions. No data access, no server state.
          files: ["web/src/features/**"],
          deny: ["@/app/**", "@/features/**", "@/data/**", "@tanstack/react-query"],
          message:
            "A feature's views and logic take data as arguments. Read and write in query.ts, action.ts or *Page.tsx, and compose features in app/.",
        },
        {
          // Shell of a feature: the only files that read and write.
          files: [
            "web/src/features/*/query.ts",
            "web/src/features/*/action.ts",
            "web/src/features/*/*Page.tsx",
            "web/src/features/**/*.test.{ts,tsx}",
          ],
          deny: ["@/app/**", "@/features/**"],
          message: "Features do not import each other or app/. Compose them in app/.",
        },
        {
          files: ["web/src/domain/**"],
          deny: [
            "@/app/**",
            "@/features/**",
            "@/data/**",
            "@/shared/ui/**",
            "react",
            "react-dom",
            "@tanstack/**",
            "wouter",
          ],
          message: "domain/ is plain types and pure functions: no React, no data access.",
        },
        {
          files: ["web/src/data/**"],
          deny: ["@/app/**", "@/features/**", "@/shared/ui/**"],
          message: "data/ talks to the Worker and knows nothing about screens.",
        },
        {
          files: ["web/src/shared/**"],
          deny: ["@/app/**", "@/features/**", "@/data/**", "@/domain/**"],
          message: "shared/ knows nothing about this product: no features, data or domain.",
        },
      ].map(({ files, deny, message }) => ({
        files,
        rules: {
          "no-restricted-imports": ["error", { patterns: [{ group: deny, message }] }] satisfies [
            "error",
            { patterns: Array<{ group: Array<string>; message: string }> },
          ],
        },
      })),
      {
        // Types earned by parsing, one shape per field (P1, D5), in the app as in the Worker.
        files: ["web/src/**"],
        rules: {
          "review/no-optional-nullable": "error",
          "review/no-type-assertion": "error",
        },
      },
      {
        // Core stays pure: the shell hands in the time, the network and the page.
        files: ["web/src/features/**", "web/src/domain/**", "web/src/shared/lib/**"],
        rules: {
          "no-restricted-globals": [
            "error",
            ...[
              "fetch",
              "XMLHttpRequest",
              "window",
              "document",
              "navigator",
              "localStorage",
              "sessionStorage",
              "location",
              "history",
            ].map((name) => ({
              name,
              message:
                "Core is pure. Touch the outside from query.ts, action.ts, *Page.tsx or a port such as camera.ts.",
            })),
          ],
          "no-restricted-properties": [
            "error",
            { object: "Date", property: "now", message: "Take the time as an argument." },
            {
              object: "Math",
              property: "random",
              message: "Take the random source as an argument.",
            },
          ],
        },
      },
      {
        files: [
          "web/src/features/*/query.ts",
          "web/src/features/*/action.ts",
          "web/src/features/*/*Page.tsx",
          "web/src/features/capture/camera.ts",
          "web/src/**/*.test.{ts,tsx}",
        ],
        rules: { "no-restricted-globals": "off", "no-restricted-properties": "off" },
      },
      {
        // The app runs in a browser, not in the Workers runtime.
        files: ["web/**"],
        env: { browser: true, worker: false },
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
  plugins: [
    react(),
    ...(lazyPlugins(() => (process.env.VITEST ? [] : [cloudflarePlugin()])) ?? []),
  ],
  resolve: {
    alias: { "@": new URL("web/src", import.meta.url).pathname },
  },
  // Vite adds this nonce to the tags it writes into index.html. The Worker replaces
  // it on each response (src/edge/shell.ts).
  html: { cspNonce: noncePlaceholder },
  build: {
    minify: true,
  },
  test: {
    projects: [
      {
        // The Worker, in Node with Miniflare (tests/d1.ts), and the lint rules.
        extends: true,
        test: {
          name: "worker",
          include: ["src/**/*.test.ts", "lint/**/*.test.ts", "scripts/**/*.test.ts"],
        },
      },
      {
        // The app's pure logic and data access: no DOM, no browser.
        extends: true,
        test: { name: "web-logic", include: ["web/src/**/*.test.ts"] },
      },
      {
        // The app's screens, driven like a person would, in real browsers.
        extends: true,
        // Listed so Vite prepares them before the first test file loads; finding one
        // halfway reloads the page and fails the files that were loading.
        optimizeDeps: {
          include: [
            "@tanstack/react-query",
            "@ui-sdk/react/button",
            "@ui-sdk/react/field",
            "@ui-sdk/react/input",
            "@ui-sdk/react/pagination",
            "@ui-sdk/react/password-input",
            "@ui-sdk/react/progress",
            "react",
            "react/jsx-runtime",
            "react/jsx-dev-runtime",
            "react-dom/client",
            "valibot",
            "vitest-browser-react",
            "wouter",
            "wouter/memory-location",
          ],
        },
        test: {
          name: "web-ui",
          include: ["web/src/**/*.browser.test.tsx"],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(
              chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {},
            ),
            instances: browsers.map((browser) => ({ browser })),
          },
        },
      },
    ],
  },
});
