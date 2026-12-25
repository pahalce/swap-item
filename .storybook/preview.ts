import type { Preview } from "@storybook/react-vite";
import { configure } from "storybook/test";

// The page of the Worker is Japanese, which decides where lines break.
document.documentElement.lang = "ja";

// CI draws WebKit without a GPU, where one frame can take a second. Waiting ends as soon
// as the condition holds, so this only moves the point of giving up.
configure({ asyncUtilTimeout: 5000 });

export default {
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
  },
} satisfies Preview;
