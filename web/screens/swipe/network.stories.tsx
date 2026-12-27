import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { SwipeScreen } from "./screen.tsx";
import { RequestError } from "../../request-error.ts";
import type { Deck } from "../../contract.ts";
import {
  book,
  card,
  cards,
  deck,
  expectTop,
  fakeClient,
  game,
  refuse,
  swipeStory,
  throwCard,
} from "./story-kit.ts";

const meta = {
  title: "スワイプ/通信の順番と再試行",
  component: SwipeScreen,
  ...swipeStory,
} satisfies Meta<typeof SwipeScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 送信の順番: Story = {
  name: "選択の応答が遅い間に戻した時、選択が届いてから取り消しを送ること",
  play: async ({ args, canvas, mount }) => {
    const slowChoice = Promise.withResolvers<null>();
    const client = fakeClient({ decide: fn(() => slowChoice.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    await throwCard(160);
    await waitFor(() => expect(client.decide).toHaveBeenCalledOnce());

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await expectTop("フィルムカメラ");
    await expect(client.undo).not.toHaveBeenCalled();
    slowChoice.resolve(null);

    await waitFor(() => expect(client.undo).toHaveBeenCalledOnce());
  },
};

const afterThrowAnimationMs = 500;
export const 戻した後のマッチ: Story = {
  name: "選択を戻した後でマッチの応答が届いた時、マッチの画面を出さないこと",
  play: async ({ args, canvas, mount }) => {
    const slowMatch = Promise.withResolvers<{ proposalId: string }>();
    const client = fakeClient({ decide: fn(() => slowMatch.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    await throwCard(160);
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await expectTop("フィルムカメラ");

    slowMatch.resolve({ proposalId: "p1" });
    await waitFor(() => expect(client.undo).toHaveBeenCalledOnce());
    await new Promise((resolve) => {
      setTimeout(resolve, afterThrowAnimationMs);
    });

    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};

export const 戻せなかった: Story = {
  name: "「ほしい」の取り消しを送れなかった時、「ほしい」に残ること",
  args: { client: fakeClient({ undo: refuse("offline") }) },
  play: async ({ canvas }) => {
    await throwCard(160);
    await canvas.findByRole("button", { name: "ほしい 1件" });

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await screen.findByText("通信できませんでした");
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();
  },
};

export const 公開が終わっていた: Story = {
  name: "選んだ品の公開が終わっていた時、理由を伝えて「ほしい」から外すこと",
  args: { client: fakeClient({ decide: refuse("unavailable") }) },
  play: async ({ canvas }) => {
    await throwCard(160);

    await screen.findByText("「フィルムカメラ」は交換済みか、公開が終わっています");
    await canvas.findByRole("button", { name: "ほしい 0件" });
  },
};

export const 続きの再試行: Story = {
  name: "続きのカードを受け取れなかった時、自動でもう一度求めること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 1), hasMore: true } },
  },
  play: async ({ args, mount }) => {
    const client = fakeClient({
      deck: fn(async () => ({ ...deck, cards: cards.slice(1) })).mockRejectedValueOnce(
        new RequestError("offline"),
      ),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await screen.findByText("通信できませんでした");

    await waitFor(() => expect(client.deck).toHaveBeenCalledTimes(2), { timeout: 10_000 });

    await throwCard(-160);
    await expectTop("双眼鏡");
  },
};

const camera = card("own-camera", "使わないカメラ");
export const 渡す品の連続変更: Story = {
  name: "渡す品を続けて変えた時、遅れて届いた前の品のカードに置き換わらないこと",
  args: {
    data: { offers: [book, game, camera], unpublished: 0, unanswered: 0, offerId: book.id, deck },
  },
  play: async ({ args, canvas, mount }) => {
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({
      deck: fn(async (itemId: string) =>
        itemId === game.id ? slowDeck.promise : { ...deck, cards: cards.slice(3) },
      ),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    const pick = async (name: string) => {
      await userEvent.click(canvas.getByRole("combobox"));
      await userEvent.click(await screen.findByRole("option", { name }));
    };
    await pick("ボードゲーム");
    await waitFor(() => expect(client.deck).toHaveBeenCalledWith(game.id));
    await pick("使わないカメラ");
    await expectTop("アコースティックギター");

    slowDeck.resolve({ ...deck, cards: cards.slice(2) });
    await slowDeck.promise;
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });

    await expectTop("アコースティックギター");
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 使わないカメラ");
  },
};

export const 渡す品を変えた後のマッチ: Story = {
  name: "渡す品を変えた後で前の品のマッチが届いた時、マッチの画面に前の渡す品を出すこと",
  play: async ({ args, canvas, mount }) => {
    const slowMatch = Promise.withResolvers<{ proposalId: string }>();
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({
      decide: fn(() => slowMatch.promise),
      deck: fn(() => slowDeck.promise),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await throwCard(160);
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "ボードゲーム" }));

    slowMatch.resolve({ proposalId: "p1" });

    const dialog = await screen.findByRole("dialog", { name: "マッチしました" });
    await expect(within(dialog).getByText("小説の文庫本セット")).toBeInTheDocument();
    await expect(within(dialog).queryByText("ボードゲーム")).toBeNull();
  },
};
