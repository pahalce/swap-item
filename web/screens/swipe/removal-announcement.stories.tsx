import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { SwipeScreen } from "./screen.tsx";
import { toaster } from "../../ui/toast.tsx";
import {
  answeredByHand,
  card,
  deck,
  expectTop,
  fakeClient,
  pause,
  refuse,
  swipeStory,
  waitOutDoubleTap,
} from "./story-kit.ts";

const readAloud: Array<string> = [];
const forgetReadAloud = () => {
  readAloud.length = 0;
};
const hiddenFromReaders = "[inert], [aria-hidden=true]";
function listenToLiveRegions() {
  const observer = new MutationObserver((records) => {
    for (const region of document.querySelectorAll("[aria-live]")) {
      const changed = records.some(({ target }) => region.contains(target));
      if (changed && region.textContent && !region.closest(hiddenFromReaders)) {
        readAloud.push(region.textContent);
      }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  return () => observer.disconnect();
}

const removals = answeredByHand();
const meta = {
  title: "スワイプ/「ほしい」から外した時の読み上げ",
  component: SwipeScreen,
  ...swipeStory,
  beforeEach: () => {
    removals.answers.length = 0;
    const stopListening = listenToLiveRegions();
    return () => {
      stopListening();
      toaster.dismiss();
    };
  },
} satisfies Meta<typeof SwipeScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const cameraLiked = [{ ...card("camera", "フィルムカメラ"), match: null, ended: false }];
const removeCamera = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
  );
const cameraRemoved = "フィルムカメラを「ほしい」から外しました";
const longerThanAnnouncementDelayMs = 300;
const removalInOpenList = {
  args: {
    data: {
      ...meta.args.data,
      deck: { ...deck, cards: deck.cards.slice(1), likes: cameraLiked },
    },
    client: fakeClient({ undo: fn(removals.send) }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();
    forgetReadAloud();
    await removeCamera();
    await waitFor(() => expect(removals.answers).toHaveLength(1));
    await pause(longerThanAnnouncementDelayMs);
  },
} satisfies Story;

export const 外れたことの読み上げ: Story = {
  ...removalInOpenList,
  name: "一覧を開いたまま「ほしい」から外した時、届いてから、どの品が外れたかが読み上げられること",
  play: async (context) => {
    await removalInOpenList.play(context);
    await expect(readAloud).toEqual([]);

    removals.answers[0]?.arrive();

    await waitFor(() => expect(readAloud).toEqual([cameraRemoved]));
    await expect(screen.getByRole("dialog", { name: "ほしい品" })).toBeVisible();
  },
};

export const 既に外れていた品の読み上げ: Story = {
  ...removalInOpenList,
  name: "「ほしい」から外す品が既に外れていた時、外れたと読み上げられること",
  args: { ...removalInOpenList.args, client: fakeClient({ undo: refuse("unavailable") }) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();
    forgetReadAloud();

    await removeCamera();

    await waitFor(() => expect(readAloud).toEqual([cameraRemoved]));
  },
};

export const 外せなかったことの読み上げ: Story = {
  ...removalInOpenList,
  name: "「ほしい」から外す操作を送れず一覧に戻った時、外れたとは読み上げず、どの品を外せなかったかが読み上げられること",
  play: async (context) => {
    await removalInOpenList.play(context);

    removals.answers[0]?.fail();

    await waitFor(() =>
      expect(readAloud).toEqual(["通信できず、「フィルムカメラ」を外せませんでした"]),
    );
    await expect(
      screen.getByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
    ).toBeVisible();
  },
};

export const 残ったマッチの読み上げ: Story = {
  ...removalInOpenList,
  name: "「ほしい」から外す間にマッチしていて一覧に戻った時、外れたとは読み上げず、マッチが残っていることだけが読み上げられること",
  play: async (context) => {
    await removalInOpenList.play(context);

    removals.answers[0]?.arrive({ proposalId: "p1" });

    await waitFor(() => expect(readAloud).toEqual(["「フィルムカメラ」とのマッチは残っています"]));
    await expect(
      screen.getByRole("link", { name: "フィルムカメラとのマッチを見る" }),
    ).toBeVisible();
  },
};

export const 外した返事より先に入れ直した品: Story = {
  name: "一覧から外した返事を待たずにその品を戻して「ほしい」に入れ直した時、外れたと読み上げられないこと",
  args: { client: fakeClient({ undo: fn(removals.send) }) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();
    forgetReadAloud();
    await removeCamera();
    await waitFor(() => expect(removals.answers).toHaveLength(1));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await expectTop("フィルムカメラ");
    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));

    removals.answers[0]?.arrive();
    await waitFor(() => expect(removals.answers).toHaveLength(2));
    removals.answers[1]?.arrive();

    await pause(longerThanAnnouncementDelayMs);
    await expect(readAloud).not.toContain(cameraRemoved);
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();
  },
};
