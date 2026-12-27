import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import oneSecond from "../../../e2e/red-then-blue.webm?url";
import type { DealtCard } from "../../contract.ts";
import eightSeconds from "./eight-seconds.webm?url";
import { SwipeScreen } from "./screen.tsx";
import { card, deck, expectTop, fakeClient, swipeStory, throwCard, topCard } from "./story-kit.ts";

const camera = {
  ...card("camera", "フィルムカメラ", "/seed/camera.jpg"),
  video: eightSeconds,
};
const kettle = {
  ...card("kettle", "ステンレスケトル", "/seed/kettle.jpg"),
  video: eightSeconds,
};
const dealt = (...cards: Array<DealtCard>) => ({
  data: { ...swipeStory.args.data, deck: { ...deck, cards } },
});

const allowedMs = 5000;
const longerThanAllowedMs = 9000;
const stillForMs = 1000;
const sampleMs = 50;

let moved = new Map<string, number>();
let lastMovedAt = 0;
function watchVideos() {
  moved = new Map();
  const positions = new WeakMap<HTMLVideoElement, number>();
  let sampledAt = performance.now();
  const sampling = setInterval(() => {
    const now = performance.now();
    for (const video of document.querySelectorAll<HTMLVideoElement>("[data-place] video")) {
      const name = video.closest("[data-place]")?.querySelector("h2")?.textContent ?? "";
      const before = positions.get(video);
      if (before !== undefined && before !== video.currentTime) {
        moved.set(name, movedMs(name) + now - sampledAt);
        lastMovedAt = now;
      }
      positions.set(video, video.currentTime);
    }
    sampledAt = now;
  }, sampleMs);
  return () => clearInterval(sampling);
}
const movedMs = (name: string) => moved.get(name) ?? 0;
const untilMoved = (name: string, ms: number) =>
  waitFor(() => expect(movedMs(name)).toBeGreaterThan(ms), { timeout: longerThanAllowedMs });
const untilStill = () =>
  waitFor(() => expect(performance.now() - lastMovedAt).toBeGreaterThan(stillForMs), {
    timeout: longerThanAllowedMs,
  });

const meta = {
  title: "スワイプ/カードの動画",
  component: SwipeScreen,
  beforeEach: () => {
    const cleanups = [swipeStory.beforeEach(), watchVideos()];
    return () => cleanups.forEach((clean) => clean());
  },
  args: { ...swipeStory.args, ...dealt(camera, kettle) },
} satisfies Meta<typeof SwipeScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 長い動画: Story = {
  name: "5秒より長い動画の時、5秒以内に止まること",
  play: async () => {
    await untilMoved("フィルムカメラ", 3000);

    await untilStill();

    await expect(movedMs("フィルムカメラ")).toBeLessThanOrEqual(allowedMs);
  },
};

export const 短い動画: Story = {
  name: "5秒より短い動画の時、5秒を超えて繰り返さないこと",
  args: dealt({ ...camera, video: oneSecond }),
  play: async () => {
    await untilMoved("フィルムカメラ", 500);

    await untilStill();

    await expect(movedMs("フィルムカメラ")).toBeLessThanOrEqual(allowedMs);
  },
};

export const 次のカード: Story = {
  name: "次のカードへ進んだ時、そのカードの動画が動き始め、5秒以内に止まること",
  play: async () => {
    await untilMoved("フィルムカメラ", 500);
    await expect(movedMs("ステンレスケトル")).toBeLessThan(stillForMs / 2);

    await throwCard(-160);

    await untilMoved("ステンレスケトル", 3000);
    await untilStill();
    await expect(movedMs("ステンレスケトル")).toBeLessThanOrEqual(allowedMs);
  },
};

export const 途中で戻す: Story = {
  name: "動画の途中で投げたカードを戻した時、残りだけが動き、合計5秒以内に止まること",
  play: async () => {
    await untilMoved("フィルムカメラ", 2000);
    await userEvent.keyboard("{ArrowLeft}");
    await expectTop("ステンレスケトル");
    const beforeUndo = movedMs("フィルムカメラ");

    await userEvent.keyboard("{Backspace}");

    await untilMoved("フィルムカメラ", beforeUndo + 500);
    await untilStill();
    await expect(movedMs("フィルムカメラ")).toBeLessThanOrEqual(allowedMs);
  },
};

const undoAfterStop = (video: string) => ({
  args: dealt({ ...camera, video }, card("lamp", "ランプ")),
  play: async () => {
    await untilMoved("フィルムカメラ", 500);
    await untilStill();
    const beforeUndo = movedMs("フィルムカメラ");
    await userEvent.keyboard("{ArrowLeft}");
    await expectTop("ランプ");

    await userEvent.keyboard("{Backspace}");

    await expectTop("フィルムカメラ");
    await new Promise((resolve) => {
      setTimeout(resolve, stillForMs);
    });
    await expect(movedMs("フィルムカメラ")).toBe(beforeUndo);
  },
});
export const 止まった長い動画へ戻す: Story = {
  name: "5秒より長い動画が止まったカードを戻した時、もう一度動かないこと",
  ...undoAfterStop(eightSeconds),
};
export const 止まった短い動画へ戻す: Story = {
  name: "5秒より短い動画が止まったカードを戻した時、もう一度動かないこと",
  ...undoAfterStop(oneSecond),
};

export const ブラウザによる中断: Story = {
  name: "タブの切り替えなどでブラウザが動画を中断して再開した時、合計5秒以内に止まること",
  play: async () => {
    await untilMoved("フィルムカメラ", 1500);
    const video = topCard().querySelector("video");
    video?.pause();
    await untilStill();

    video?.play().catch(() => undefined);

    await untilMoved("フィルムカメラ", 3000);
    await untilStill();
    await expect(movedMs("フィルムカメラ")).toBeLessThanOrEqual(allowedMs);
  },
};

export const 渡す品の変更: Story = {
  name: "渡す品を変えて同じ品がまた出た時、動画が最初から動き、5秒以内に止まること",
  args: {
    client: fakeClient({ deck: fn(async () => ({ ...deck, cards: [camera] })) }),
  },
  play: async ({ canvas }) => {
    await untilMoved("フィルムカメラ", 500);
    await untilStill();
    const beforeChange = movedMs("フィルムカメラ");

    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: /ボードゲーム/u }));

    await untilMoved("フィルムカメラ", beforeChange + 3000);
    await untilStill();
    await expect(movedMs("フィルムカメラ") - beforeChange).toBeLessThanOrEqual(allowedMs);
  },
};

export const 見送った品をもう一度見る: Story = {
  name: "見送った品をもう一度見る時、動画が最初から動き、5秒以内に止まること",
  args: {
    ...dealt(camera),
    client: fakeClient({ deck: fn(async () => ({ ...deck, cards: [camera], hasPassed: true })) }),
  },
  play: async ({ canvas }) => {
    await untilMoved("フィルムカメラ", 500);
    await untilStill();
    const beforePass = movedMs("フィルムカメラ");
    await userEvent.keyboard("{ArrowLeft}");

    await userEvent.click(await canvas.findByRole("button", { name: "見送った品をもう一度見る" }));

    await untilMoved("フィルムカメラ", beforePass + 3000);
    await untilStill();
    await expect(movedMs("フィルムカメラ") - beforePass).toBeLessThanOrEqual(allowedMs);
  },
};
