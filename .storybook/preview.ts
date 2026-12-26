import "../web/styles-with-fonts.ts";
import type { Preview } from "@storybook/react-vite";
import { configure } from "storybook/test";

document.documentElement.lang = "ja";

const patienceForSoftwareRenderingMs = 5000;
configure({ asyncUtilTimeout: patienceForSoftwareRenderingMs });

export default {
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
  },
} satisfies Preview;
