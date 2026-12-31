import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { SwipeScreen } from "./screen.tsx";
import type { Deck } from "../../contract.ts";
import {
  deck,
  expectTop,
  fakeClient,
  hold,
  pause,
  shiftOf,
  swipeStory,
  throwCard,
  topCard,
  waitOutDoubleTap,
} from "./story-kit.ts";

const meta = {
  title: "スワイプ/カードの操作",
  component: SwipeScreen,
  ...swipeStory,
} satisfies Meta<typeof SwipeScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 指への追従: Story = {
  name: "カードを動かしている時、指と同じだけ動き、しきい値でボタンも反応すること",
  play: async ({ canvas }) => {
    const held = await hold(130);

    await expect(shiftOf(held.el, 0, -held.el.offsetHeight / 6)).toBeCloseTo(130, 0);
    await expect(held.el.closest("[data-armed]")).toHaveAttribute("data-armed", "like");

    await held.moveTo(20);
    await expect(document.querySelector("[data-armed]")).toBeNull();
    held.rest();
    held.up();
    await expect(canvas.getByRole("button", { name: "ほしい 0件" })).toBeVisible();
  },
};

export const 右へ投げる: Story = {
  name: "右へ投げた時、「ほしい」に入り次のカードが出ること",
  play: async ({ args, canvas }) => {
    await throwCard(160);

    await expectTop("双眼鏡");
    await canvas.findByRole("button", { name: "ほしい 1件" });
    await expect(args.client.decide).toHaveBeenCalledWith({
      itemId: "book",
      targetId: "camera",
      decision: "like",
    });
  },
};

export const 左へ投げる: Story = {
  name: "左へ投げた時、見送って次のカードが出ること",
  play: async ({ args, canvas }) => {
    await throwCard(-160);

    await expectTop("双眼鏡");
    await expect(canvas.getByRole("button", { name: "ほしい 0件" })).toBeVisible();
    await expect(args.client.decide).toHaveBeenCalledWith({
      itemId: "book",
      targetId: "camera",
      decision: "pass",
    });
  },
};

export const 軽くはじく: Story = {
  name: "しきい値より短くても素早くはじいた時、投げたと判定されること",
  play: async () => {
    const flick = await hold(66, 3);
    flick.up();

    await expectTop("双眼鏡");
  },
};

export const 思い直す: Story = {
  name: "しきい値の手前で止めて離した時、何も決めずに元の位置へ戻ること",
  play: async ({ args }) => {
    const held = await hold(60);
    held.rest();
    held.up();

    await waitFor(() => expect(Math.abs(shiftOf(topCard()))).toBeLessThan(0.5));
    await expectTop("フィルムカメラ");
    await expect(args.client.decide).not.toHaveBeenCalled();
  },
};

export const 表示どおりに決まる: Story = {
  name: "「ほしい」が出たまま少し戻して離した時、表示のとおり「ほしい」に入ること",
  play: async ({ canvas }) => {
    const held = await hold(130);
    await held.moveTo(110);
    await expect(held.el.closest("[data-armed]")).toHaveAttribute("data-armed", "like");
    held.rest();

    held.up();

    await expectTop("双眼鏡");
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();
  },
};

export const 途中でつかむ: Story = {
  name: "戻る途中のカードをつかんだ時、その場から続けて動かせること",
  play: async () => {
    const held = await hold(84);
    held.rest();
    held.up();

    const again = await hold(20, 1);

    await expect(shiftOf(again.el)).toBeGreaterThan(80);
    await again.moveTo(140);
    again.up();
    await expectTop("双眼鏡");
  },
};

const longerThanClickAfterDragMs = 120;
export const つかみ直して離す: Story = {
  name: "戻る途中のカードをつかみ直し、動かさずに離した時、詳細が開かないこと",
  play: async () => {
    const held = await hold(60);
    held.rest();
    held.up();
    const again = await hold(0, 1);
    await pause(longerThanClickAfterDragMs);

    again.up();
    await fireEvent.click(again.el);

    await pause(longerThanClickAfterDragMs);
    await expect(screen.queryByRole("dialog")).toBeNull();
    await expectTop("フィルムカメラ");
  },
};

export const 続けて投げる: Story = {
  name: "前のカードが飛んでいる間に次を投げた時、両方の選択が届くこと",
  play: async ({ args }) => {
    await throwCard(160);
    await throwCard(-160);

    await expectTop("ステンレスケトル");
    await expect(args.client.decide).toHaveBeenCalledTimes(2);
  },
};

export const ひとつ戻す: Story = {
  name: "戻すボタンを押した時、直前のカードが戻り「ほしい」からも外れること",
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await canvas.findByRole("button", { name: "ほしい 1件" });

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await expectTop("フィルムカメラ");
    await expect(canvas.getByRole("button", { name: "ほしい 0件" })).toBeVisible();
    await waitFor(() => expect(Math.abs(shiftOf(topCard()))).toBeLessThan(0.5));
    await expect(args.client.undo).toHaveBeenCalledOnce();
  },
};

export const キーボード: Story = {
  name: "矢印キーとBackspaceを押した時、待たずに選択と取り消しができること",
  play: async ({ canvas }) => {
    await userEvent.keyboard("{ArrowRight}{ArrowLeft}{ArrowRight}{Backspace}");

    await expectTop("ステンレスケトル");
    await expect(shiftOf(topCard())).toBe(0);
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();
  },
};

export const 押さえたまま: Story = {
  name: "カードを押さえている間、キーやボタンで別のカードが動かないこと",
  play: async ({ args, canvas }) => {
    const held = await hold(0, 1);

    await userEvent.keyboard("{ArrowRight}");
    await fireEvent.click(canvas.getByRole("button", { name: "ほしい" }));

    await expectTop("フィルムカメラ");
    held.up();
    await expect(args.client.decide).not.toHaveBeenCalled();
  },
};

const stamp = (side: string) =>
  Number(topCard().querySelector<HTMLElement>(`[data-stamp=${side}]`)?.style.opacity);
export const 初めての人: Story = {
  name: "初めて開いた時、カードが左右に揺れて両方の選択を見せ、元に戻ること",
  args: { hint: () => true },
  play: async () => {
    await waitFor(() => expect(stamp("like")).toBeGreaterThan(0.3), { timeout: 3000 });
    await waitFor(() => expect(stamp("pass")).toBeGreaterThan(0.3), { timeout: 3000 });
    await waitFor(() => expect(shiftOf(topCard())).toBe(0), { timeout: 3000 });
  },
};

export const 見本の途中で決める: Story = {
  name: "見本の動きの途中で詳細から決めた時、カードが戻らずに画面の外へ消えること",
  args: { hint: () => true },
  play: async ({ canvas }) => {
    const decided = topCard();
    await waitFor(() => expect(stamp("like")).toBeGreaterThan(0), { timeout: 3000 });
    await userEvent.click(canvas.getByRole("button", { name: "詳細" }));
    const sheet = await screen.findByRole("dialog", { name: "フィルムカメラ" });
    await waitOutDoubleTap();

    await userEvent.click(within(sheet).getByRole("button", { name: "ほしい" }));

    await expectTop("双眼鏡");
    await waitFor(() => expect(decided.style.visibility).toBe("hidden"), { timeout: 5000 });
    await expect(shiftOf(decided)).toBeGreaterThan(window.innerWidth / 2);
  },
};

export const 見本の途中で戻す: Story = {
  name: "すぐに1枚目を決め、2枚目の見本の途中で「戻す」を押した時、下になった2枚目が元の位置に戻ること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: [], hasMore: true } },
    hint: () => true,
  },
  play: async ({ args, canvas, mount }) => {
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => slowDeck.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    slowDeck.resolve(deck);
    await expectTop("フィルムカメラ");
    await userEvent.keyboard("{ArrowRight}");
    await expectTop("双眼鏡");
    const second = topCard();
    await waitFor(() => expect(stamp("like")).toBeGreaterThan(0.3), { timeout: 3000 });

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await expectTop("フィルムカメラ");
    await waitFor(() => expect(Math.abs(shiftOf(second))).toBeLessThan(0.5));
  },
};
