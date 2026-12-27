import tailwindcss from "@tailwindcss/vite";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "vite-plus/test/browser-playwright";
import { devices } from "playwright";
import { defineConfig } from "vite-plus";

const softwareRenderingTimeoutMs = 30_000;
const fewerPixelsForSoftwareRendering = { deviceScaleFactor: 1 };

const target = (
  name: string,
  browser: "chromium" | "webkit",
  device: string,
  overrides: { deviceScaleFactor?: number } = {},
) => {
  const { viewport, defaultBrowserType: _, ...deviceOptions } = devices[device] ?? {};
  const contextOptions = { ...deviceOptions, ...overrides };
  return {
    name,
    browser,
    ...(viewport && {
      env: { STORY_WIDTH: `${viewport.width}px`, STORY_HEIGHT: `${viewport.height}px` },
    }),
    provider: playwright({ contextOptions }),
  };
};

export default defineConfig({
  plugins: [tailwindcss(), storybookTest({ configDir: ".storybook" })],
  test: {
    testTimeout: softwareRenderingTimeoutMs,
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      instances: [
        target("chrome", "chromium", "Desktop Chrome"),
        target("safari", "webkit", "Desktop Safari"),
        target("iphone", "webkit", "iPhone 17", fewerPixelsForSoftwareRendering),
        target("android", "chromium", "Pixel 10"),
      ],
    },
  },
});
