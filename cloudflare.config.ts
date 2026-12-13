import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// `--mode staging` で stg 環境、それ以外（本番デプロイ・ローカル開発）は本番と同じ設定になる。
// D1 の ID は .github/workflows のマイグレーションでも使っている。
const ENVIRONMENTS = {
  production: {
    workerName: "swap-item",
    database: { id: "79f97450-7cea-4b31-9721-43ca7fb31830", name: "swap-item-db" },
  },
  staging: {
    workerName: "swap-item-stg",
    database: { id: "8023eb3b-fe2d-4ca7-b606-79c2f57c68c7", name: "swap-item-stg-db" },
  },
} as const;

export default defineConfig(({ mode }) => {
  const environment = mode === "staging" ? ENVIRONMENTS.staging : ENVIRONMENTS.production;

  return {
    worker: {
      name: environment.workerName,
      compatibilityDate: "2026-12-08",
      entrypoint,
      triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
      env: { DB: bindings.d1(environment.database) },
    },
  };
});
