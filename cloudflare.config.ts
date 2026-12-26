import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

import { ENVIRONMENTS } from "./environments.ts";

const logsWithoutTokensInUrls = {
  redactQueryString: true,
  logs: { enabled: true, invocationLogs: false },
};

export default defineConfig(({ mode }) => {
  const environment = mode === "staging" ? ENVIRONMENTS.staging : ENVIRONMENTS.production;

  return {
    worker: {
      name: environment.workerName,
      compatibilityDate: "2026-12-08",
      compatibilityFlags: ["nodejs_compat"],
      entrypoint,
      observability: logsWithoutTokensInUrls,
      triggers: [triggers.scheduled({ schedule: "0 * * * *" })],
      env: {
        DB: bindings.d1(environment.database),
        GOOGLE_CLIENT_ID: bindings.secret(),
        GOOGLE_CLIENT_SECRET: bindings.secret(),
        PHOTOS: bindings.r2({ name: environment.workerName + "-photos" }),
      },
    },
  };
});
