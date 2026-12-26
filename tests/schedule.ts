import app from "./app.ts";

export const runSchedule = (env: Parameters<typeof app.scheduled>[1]) =>
  app.scheduled({ scheduledTime: Date.now(), cron: "", noRetry() {} }, env);
