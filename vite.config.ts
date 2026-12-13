import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, lazyPlugins } from "vite-plus";

export default defineConfig({
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  // Tests run in Node with Miniflare (tests/d1.ts), so the Workers runtime plugin stays out of Vitest.
  plugins: lazyPlugins(() => (process.env.VITEST ? [] : [cloudflare()])),
  build: {
    minify: true,
  },
});
