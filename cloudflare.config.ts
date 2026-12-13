import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "swap-item",
    compatibilityDate: "2026-12-08",
    entrypoint,
    triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
    env: { DB: bindings.d1({ id: "79f97450-7cea-4b31-9721-43ca7fb31830", name: "swap-item-db" }) },
  },
});
