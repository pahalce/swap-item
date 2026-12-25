import type { StorybookConfig } from "@storybook/react-vite";

export default {
  stories: ["../web/**/*.stories.tsx"],
  addons: ["@storybook/addon-vitest", "@storybook/addon-a11y"],
  framework: {
    name: "@storybook/react-vite",
    // The root config is for the Worker.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  staticDirs: ["../public"],
  core: { disableTelemetry: true },
} satisfies StorybookConfig;
