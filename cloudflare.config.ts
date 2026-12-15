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
      triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
      // Requests that match no asset reach the Worker anyway. The app's HTML is an
      // asset too, but only the Worker may serve it, with a nonce and the security
      // headers (src/edge/shell.ts), so a direct request for the file goes to the
      // Worker, which has no such route.
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/", "/index.html"],
      },
      env: {
        DB: bindings.d1(environment.database),
        PHOTOS: bindings.r2({ name: environment.workerName + "-photos" }),
        ASSETS: bindings.assets(),
      },
    },
  };
});
