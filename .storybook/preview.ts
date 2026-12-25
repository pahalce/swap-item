import type { Preview } from "@storybook/react-vite";

// The page of the Worker is Japanese, which decides where lines break.
document.documentElement.lang = "ja";

export default {
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
  },
} satisfies Preview;
