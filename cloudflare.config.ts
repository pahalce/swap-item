import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "swap-item",
    compatibilityDate: "2026-12-08",
    entrypoint,
    env: { DB: bindings.d1({ id: "79f97450-7cea-4b31-9721-43ca7fb31830", name: "swap-item-db" }) },
  },
});
