import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { SwipeScreen } from "./screen.tsx";
import { RequestError } from "../../request-error.ts";
import type { Deck } from "../../contract.ts";
import { toaster } from "../../ui/toast.tsx";
import { book, card, cards, deck, expectTop, fakeClient, game, throwCard } from "./story-kit.ts";

const meta = {
  title: "スワイプ/通信の順番と再試行",
  component: SwipeScreen,
  beforeEach: () => () => toaster.dismiss(),
  args: {
    data: { offers: [book, game], unpublished: 0, unanswered: 0, offerId: book.id, deck },
    client: fakeClient(),
    hint: (): boolean => false,
  },
} satisfies Meta<typeof SwipeScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const refuse = (failure: "offline" | "unavailable") =>
  fn(async () => {
    throw new RequestError(failure);
  });

const slowChoice = Promise.withResolvers<null>();
export const 送信の順番: Story = {
  name: "選択の応答が遅い間に戻した時、選択が届いてから取り消しを送ること",
  args: { client: fakeClient({ decide: fn(() => slowChoice.promise) }) },
  play: async ({ args, canvas }) => {
    await throwCard(160);
    await waitFor(() => expect(args.client.decide).toHaveBeenCalledOnce());

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await expectTop("フィルムカメラ");
    await expect(args.client.undo).not.toHaveBeenCalled();
    slowChoice.resolve(null);

    await waitFor(() => expect(args.client.undo).toHaveBeenCalledOnce());
  },
};

const afterThrowAnimationMs = 500;
const slowMatch = Promise.withResolvers<{ proposalId: string }>();
export const 戻した後のマッチ: Story = {
  name: "選択を戻した後でマッチの応答が届いた時、マッチの画面を出さないこと",
  args: { client: fakeClient({ decide: fn(() => slowMatch.promise) }) },
  play: async ({ args, canvas }) => {
    await throwCard(160);
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await expectTop("フィルムカメラ");

    slowMatch.resolve({ proposalId: "p1" });
    await waitFor(() => expect(args.client.undo).toHaveBeenCalledOnce());
    await new Promise((resolve) => {
      setTimeout(resolve, afterThrowAnimationMs);
    });

    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};

export const 外してもマッチが残る: Story = {
  name: "「ほしい」から外してもマッチが残る時、そのことを伝えて一覧に戻すこと",
  args: { client: fakeClient({ undo: fn(async () => ({ proposalId: "p1" })) }) },
  play: async ({ canvas }) => {
    await throwCard(160);
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));

    await userEvent.click(
      await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
    );

    await screen.findByText("「フィルムカメラ」とのマッチは残っています");
    await screen.findByRole("link", { name: "フィルムカメラとのマッチを見る" });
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

function failsOnceThenDeals(next: Deck) {
  let asked = 0;
  return async () => {
    asked++;
    if (asked === 1) {
      throw new RequestError("offline");
    }
    return next;
  };
}
export const 続きの再試行: Story = {
  name: "続きのカードを受け取れなかった時、自動でもう一度求めること",
  args: {
    data: {
      offers: [book],
      unpublished: 0,
      unanswered: 0,
      offerId: book.id,
      deck: { ...deck, cards: cards.slice(0, 1), hasMore: true },
    },
    client: fakeClient({ deck: fn(failsOnceThenDeals({ ...deck, cards: cards.slice(1) })) }),
  },
  play: async ({ args }) => {
    await screen.findByText("通信できませんでした");

    await waitFor(() => expect(args.client.deck).toHaveBeenCalledTimes(2), { timeout: 10_000 });

    await throwCard(-160);
    await expectTop("双眼鏡");
  },
};

const slowDeck = Promise.withResolvers<Deck>();
const camera = card("own-camera", "使わないカメラ");
export const 渡す品の連続変更: Story = {
  name: "渡す品を続けて変えた時、遅れて届いた前の品のカードに置き換わらないこと",
  args: {
    data: { offers: [book, game, camera], unpublished: 0, unanswered: 0, offerId: book.id, deck },
    client: fakeClient({
      deck: fn(async (itemId: string) =>
        itemId === game.id ? slowDeck.promise : { ...deck, cards: cards.slice(3) },
      ),
    }),
  },
  play: async ({ args, canvas }) => {
    const pick = async (name: string) => {
      await userEvent.click(canvas.getByRole("combobox"));
      await userEvent.click(await screen.findByRole("option", { name }));
    };
    await pick("ボードゲーム");
    await waitFor(() => expect(args.client.deck).toHaveBeenCalledWith(game.id));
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

let matchAfterChange = Promise.withResolvers<{ proposalId: string }>();
const deckAfterMatch = Promise.withResolvers<Deck>();
export const 渡す品を変えた後のマッチ: Story = {
  name: "渡す品を変えた後で前の品のマッチが届いた時、マッチの画面に前の渡す品を出すこと",
  args: {
    client: fakeClient({
      decide: fn(() => matchAfterChange.promise),
      deck: fn(() => deckAfterMatch.promise),
    }),
  },
  beforeEach: () => {
    matchAfterChange = Promise.withResolvers();
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "ボードゲーム" }));

    matchAfterChange.resolve({ proposalId: "p1" });

    const dialog = await screen.findByRole("dialog", { name: "マッチしました" });
    await expect(within(dialog).getByText("小説の文庫本セット")).toBeInTheDocument();
    await expect(within(dialog).queryByText("ボードゲーム")).toBeNull();
  },
};
