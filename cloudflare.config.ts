import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

import { ENVIRONMENTS } from "./environments.ts";

// `--mode staging` で stg 環境、それ以外（本番デプロイ・ローカル開発）は本番と同じ設定になる。
export default defineConfig(({ mode }) => {
  const environment = mode === "staging" ? ENVIRONMENTS.staging : ENVIRONMENTS.production;

  return {
    worker: {
      name: environment.workerName,
      compatibilityDate: "2026-12-08",
      entrypoint,
      // Keeps what the code reports. Requests are not recorded: their URLs carry the tokens of
      // recording links and sign-ins.
      observability: { redactQueryString: true, logs: { enabled: true, invocationLogs: false } },
      triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
      env: {
        DB: bindings.d1(environment.database),
        // A deployment without them is refused: nobody could log in (docs/deployment.md).
        GOOGLE_CLIENT_ID: bindings.secret(),
        GOOGLE_CLIENT_SECRET: bindings.secret(),
        PHOTOS: bindings.r2({ name: environment.workerName + "-photos" }),
      },
    },
  };
});
