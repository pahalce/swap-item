import "../web/styles-with-fonts.ts";
import type { Preview } from "@storybook/react-vite";
import { configure } from "storybook/test";

document.documentElement.lang = "ja";

const patienceForSoftwareRenderingMs = 5000;
const copyForScreenReaders = "[data-ui-sdk-announcer]";
configure(({ defaultIgnore }) => ({
  asyncUtilTimeout: patienceForSoftwareRenderingMs,
  defaultIgnore: `${defaultIgnore}, ${copyForScreenReaders}`,
}));

declare global {
  interface ImportMetaEnv {
    readonly STORY_WIDTH?: string;
    readonly STORY_HEIGHT?: string;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}
const { STORY_WIDTH: width, STORY_HEIGHT: height } = import.meta.env;
const testedDevice = width &&
  height && {
    parameters: {
      viewport: { options: { tested: { name: "tested", styles: { width, height } } } },
    },
    initialGlobals: { viewport: { value: "tested" } },
  };

export default {
  ...testedDevice,
  parameters: {
    ...(testedDevice && testedDevice.parameters),
    layout: "fullscreen",
    a11y: { test: "error" },
  },
} satisfies Preview;
