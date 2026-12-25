import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "vite-plus/test/browser-playwright";
import { devices } from "playwright";
import { defineConfig } from "vite-plus";

const target = (name: string, browser: "chromium" | "webkit", device: string) => {
  const { viewport, defaultBrowserType: _, ...contextOptions } = devices[device] ?? {};
  return {
    name,
    browser,
    ...(viewport && { viewport }),
    provider: playwright({ contextOptions }),
  };
};

// Every story runs in the four targets we support.
export default defineConfig({
  plugins: [storybookTest({ configDir: ".storybook" })],
  test: {
    // WebKit draws without a GPU in CI, several times slower than a phone.
    testTimeout: 30_000,
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      instances: [
        target("chrome", "chromium", "Desktop Chrome"),
        target("safari", "webkit", "Desktop Safari"),
        target("iphone", "webkit", "iPhone 17"),
        target("android", "chromium", "Pixel 10"),
      ],
    },
  },
});
