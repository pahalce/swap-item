import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["migrations/**"],
  },
  lint: {
    plugins: ["oxc", "typescript", "unicorn"],
    categories: {
      correctness: "error",
    },
    env: {
      builtin: true,
      worker: true,
    },
    ignorePatterns: ["dist/**", ".cloudflare/**", ".wrangler/**", "migrations/**"],
    rules: {
      "typescript/ban-ts-comment": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-non-null-assertion": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
  },
  // lazyPlugins returns undefined when plugins are skipped; exactOptionalPropertyTypes
  // rejects an explicit undefined, so fall back to an empty list.
  plugins: lazyPlugins(() => [cloudflare()]) ?? [],
  build: {
    minify: true,
  },
});
