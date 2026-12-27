import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

const meta = { title: "画面の幅", render: () => <main>画面の幅</main> } satisfies Meta;
export default meta;

export const 端末ごとの幅: StoryObj<typeof meta> = {
  name: "指で操作する端末の時は狭い画面の並び、マウスの時は広い画面の並びになること",
  play: async () => {
    const touch = matchMedia("(pointer: coarse)").matches;

    await expect(matchMedia("(min-width: 60rem)").matches).toBe(!touch);
  },
};
