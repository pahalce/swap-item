import { defineConfig, devices } from "@playwright/test";

const accountSpecs = ["account.spec.ts", "connect.spec.ts"];
const fakeCameraSpec = "recording.spec.ts";

// Runs against the built Worker: `pnpm build` first.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { ignoreHTTPSErrors: true, locale: "ja-JP", trace: "on-first-retry" },
  projects: [
    { name: "chrome", use: devices["Desktop Chrome"] },
    {
      name: "safari",
      use: devices["Desktop Safari"],
      testIgnore: [...accountSpecs, fakeCameraSpec],
    },
    { name: "iphone", use: devices["iPhone 17"], testIgnore: fakeCameraSpec },
    { name: "android", use: devices["Pixel 10"], testIgnore: accountSpecs },
  ],
});
