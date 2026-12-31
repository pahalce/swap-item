import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { SwipeScreen } from "./screen.tsx";
import type { Deck } from "../../contract.ts";
import { RequestError } from "../../request-error.ts";
import { toaster } from "../../ui/toast.tsx";
import {
  book,
  card,
  changeOffer,
  deck,
  expectTop,
  fakeClient,
  matchAndDecideLater,
  refuse,
  shiftOf,
  swipeStory,
  throwCard,
  topCard,
  waitOutDoubleTap,
} from "./story-kit.ts";

const meta = {
  title: "スワイプ/送信の失敗",
  component: SwipeScreen,
  ...swipeStory,
} satisfies Meta<typeof SwipeScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 送れなかった: Story = {
  name: "選択を送れなかった時、理由を伝え、見えているカードの後にもう一度出ること",
  args: {
    client: fakeClient({
      decide: fn(async ({ targetId }) => {
        if (targetId === "camera") {
          throw new RequestError("offline");
        }
        return null;
      }),
    }),
  },
  play: async ({ canvas }) => {
    await throwCard(160);

    await screen.findByText("送れませんでした。このカードはもう一度出てきます");
    await expect(canvas.getByRole("button", { name: "ほしい 0件" })).toBeVisible();
    await expectTop("双眼鏡");
    for (const next of ["ステンレスケトル", "アコースティックギター", "フィルムカメラ"]) {
      await throwCard(-160);
      await expectTop(next);
    }
  },
};

export const 外せなかった: Story = {
  name: "「ほしい」から外す操作を送れなかった時、一覧に戻ること",
  args: {
    client: fakeClient({ undo: refuse("offline") }),
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();

    await userEvent.click(
      await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
    );

    await screen.findByText("通信できませんでした");
    await expect(
      await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
    ).toBeVisible();
  },
};

export const 渡す品がなくなった: Story = {
  name: "渡す品が交換済みになっていた時、選び直せると伝えること",
  args: {
    client: fakeClient({ decide: refuse("no_offer") }),
  },
  play: async () => {
    await throwCard(160);

    await screen.findByText("この渡す品は、もう交換に出せません");
    await waitFor(() => expect(screen.getByRole("button", { name: "選び直す" })).toBeVisible());
  },
};

export const 出し直しの取り消し: Story = {
  name: "送れなかったカードを自分で戻した時、同じカードが二度出ないこと",
  args: {
    client: fakeClient({ decide: refuse("offline") }),
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    await screen.findByText("送れませんでした。このカードはもう一度出てきます");

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await expectTop("フィルムカメラ");
    await expect(
      [...document.querySelectorAll("[data-place] h2")].filter(
        ({ textContent }) => textContent === "フィルムカメラ",
      ),
    ).toHaveLength(1);
  },
};

export const 出し直したカードを戻す: Story = {
  name: "もう一度出たカードを選んでから戻した時、そのカードが手元に戻り操作できること",
  play: async ({ args, canvas, mount }) => {
    const client = fakeClient({
      decide: fn(async () => null).mockRejectedValueOnce(new RequestError("offline")),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await throwCard(160);
    await screen.findByText("送れませんでした。このカードはもう一度出てきます");
    for (const next of ["ステンレスケトル", "アコースティックギター", "フィルムカメラ"]) {
      await throwCard(-160);
      await expectTop(next);
    }
    await throwCard(160);
    await canvas.findByRole("heading", { name: "全部見ました" });

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await expectTop("フィルムカメラ");
    await waitFor(() => expect(Math.abs(shiftOf(topCard()))).toBeLessThan(0.5));
    await throwCard(-160);
    await canvas.findByRole("heading", { name: "全部見ました" });
  },
};

type Remaining = { proposalId: string } | null;
function answeredByHand() {
  const answers: Array<{ arrive: (match?: Remaining) => void; fail: () => void }> = [];
  return {
    answers,
    sent: (count: number) => waitFor(() => expect(answers).toHaveLength(count)),
    send: () =>
      new Promise<Remaining>((resolve, reject) => {
        answers.push({
          arrive: (match = null) => resolve(match),
          fail: () => reject(new RequestError("offline")),
        });
      }),
  };
}
export const 二度送れなかったカード: Story = {
  name: "2枚とも送れず、1枚だけ選び直した後に残りがまた送れなかった時、そのカードをまたスワイプできること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: deck.cards.slice(0, 2) } },
  },
  play: async ({ args, canvas, mount }) => {
    const slow = answeredByHand();
    const client = fakeClient({ decide: fn(slow.send) });
    await mount(<SwipeScreen {...args} client={client} />);

    const want = async () => {
      const sent = slow.answers.length;
      await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
      await slow.sent(sent + 1);
    };
    await want();
    await want();
    slow.answers[1]?.fail();
    await expectTop("双眼鏡");
    slow.answers[0]?.fail();
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await want();
    slow.answers[2]?.arrive();
    await expectTop("フィルムカメラ");
    await want();
    await canvas.findByRole("heading", { name: "全部見ました" });

    slow.answers[3]?.fail();

    await expectTop("フィルムカメラ");
    await throwCard(-160);
    await canvas.findByRole("heading", { name: "全部見ました" });
  },
};

export const 戻せないまま見送ったカード: Story = {
  name: "「ほしい」を戻した返事を待たずに見送り、戻す送信だけが失敗した時、「ほしい」に残らないこと",
  play: async ({ args, canvas, mount }) => {
    const slowRemoval = answeredByHand();
    const client = fakeClient({ undo: fn(slowRemoval.send) });
    await mount(<SwipeScreen {...args} client={client} />);

    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await slowRemoval.sent(1);
    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));
    await expectTop("双眼鏡");

    slowRemoval.answers[0]?.fail();

    await screen.findByText("通信できませんでした");
    await waitFor(() =>
      expect(client.decide).toHaveBeenLastCalledWith({
        itemId: book.id,
        targetId: "camera",
        decision: "pass",
      }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 0件" }));
    await screen.findByText("「ほしい」を選んだ品が、ここに並びます。");
  },
};

export const マッチが残ったまま見送ったカード: Story = {
  name: "「ほしい」を戻した返事を待たずに見送り、マッチが残っていると分かった時、「ほしい」に戻ること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: deck.cards.slice(1) } },
  },
  play: async ({ args, canvas, mount }) => {
    const slowRemoval = answeredByHand();
    const client = fakeClient({
      decide: fn(async ({ decision }) => (decision === "pass" ? { proposalId: "p1" } : null)),
      undo: fn(slowRemoval.send),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await slowRemoval.sent(1);
    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));
    await expectTop("ステンレスケトル");

    slowRemoval.answers[0]?.arrive({ proposalId: "p1" });

    await screen.findByText("「双眼鏡」とのマッチは残っています");
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await screen.findByRole("link", { name: "双眼鏡とのマッチを見る" });
  },
};

export const 返事済みのマッチを見送ったカード: Story = {
  name: "マッチが残って手元に戻ったカードを見送った時、残っていると伝え、「ほしい」に残ること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: deck.cards.slice(1) } },
    client: fakeClient({
      decide: fn(async ({ decision }) => (decision === "pass" ? { proposalId: "p1" } : null)),
      undo: fn(async () => ({ proposalId: "p1" })),
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await screen.findByText("「双眼鏡」とのマッチは残っています");
    toaster.dismiss();
    await waitFor(() =>
      expect(screen.queryByText("「双眼鏡」とのマッチは残っています")).toBeNull(),
    );

    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));

    await screen.findByText("「双眼鏡」とのマッチは残っています");
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await screen.findByRole("link", { name: "双眼鏡とのマッチを見る" });
  },
};

export const 外せないまま戻したカード: Story = {
  name: "一覧から外した返事を待たずに戻し、外す送信だけが失敗した時、「ほしい」に残らないこと",
  play: async ({ args, canvas, mount }) => {
    const slowRemoval = answeredByHand();
    const client = fakeClient({ undo: fn(slowRemoval.send) });
    await mount(<SwipeScreen {...args} client={client} />);

    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();
    await userEvent.click(
      await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
    );
    await slowRemoval.sent(1);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await expectTop("フィルムカメラ");

    slowRemoval.answers[0]?.fail();
    await slowRemoval.sent(2);
    slowRemoval.answers[1]?.arrive();

    await screen.findByText("通信できませんでした");
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 0件" }));
    await screen.findByText("「ほしい」を選んだ品が、ここに並びます。");
  },
};

const unsent = refuse("offline");
export const 届かないまま戻したカード: Story = {
  name: "「ほしい」と「戻す」がどちらも送れなかった時、「ほしい」に入らないこと",
  args: { client: fakeClient({ decide: unsent, undo: unsent }) },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await screen.findByText("通信できませんでした");

    await expectTop("フィルムカメラ");
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 0件" }));
    await screen.findByText("「ほしい」を選んだ品が、ここに並びます。");
  },
};

const undoUnsentAfterMatch = {
  args: {
    client: fakeClient({
      decide: fn(async ({ decision }) => (decision === "like" ? { proposalId: "p1" } : null)),
      undo: unsent,
    }),
  },
  play: async ({ canvas }) => {
    await matchAndDecideLater();
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await screen.findByText("通信できませんでした");
  },
} satisfies Story;

export const マッチを戻せなかった: Story = {
  ...undoUnsentAfterMatch,
  name: "マッチした品の「戻す」を送れなかった時、残っているマッチが件数に入ること",
  play: async (context) => {
    await undoUnsentAfterMatch.play(context);

    await expect(
      context.canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }),
    ).toBeVisible();
  },
};

export const 戻せなかったマッチを見送る: Story = {
  ...undoUnsentAfterMatch,
  name: "マッチした品の「戻す」を送れず、その品を見送ってマッチが消えた時、件数から外れること",
  play: async (context) => {
    const { canvas } = context;
    await undoUnsentAfterMatch.play(context);
    await canvas.findByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u });

    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));

    await waitFor(() =>
      expect(canvas.queryByRole("link", { name: /あなたが決めるマッチ/u })).toBeNull(),
    );
  },
};

export const 公開が終わったマッチを戻す: Story = {
  name: "マッチした品の公開が終わっていて「戻す」が断られた時、消えたマッチが件数から外れること",
  args: {
    client: fakeClient({
      decide: fn(async () => ({ proposalId: "p1" })),
      undo: refuse("unavailable"),
    }),
  },
  play: async ({ canvas }) => {
    await matchAndDecideLater();
    await canvas.findByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u });

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await waitFor(() =>
      expect(canvas.queryByRole("link", { name: /あなたが決めるマッチ/u })).toBeNull(),
    );
  },
};

export const 戻せないまま公開が終わったマッチを見送る: Story = {
  name: "マッチした品の「戻す」を送れず、その間に品の公開が終わって見送りも断られた時、件数から外れること",
  args: {
    client: fakeClient({
      decide: fn(async ({ decision }) => {
        if (decision === "pass") {
          throw new RequestError("unavailable");
        }
        return { proposalId: "p1" };
      }),
      undo: unsent,
    }),
  },
  play: async (context) => {
    const { canvas } = context;
    await undoUnsentAfterMatch.play(context);
    await canvas.findByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u });

    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));

    await waitFor(() =>
      expect(canvas.queryByRole("link", { name: /あなたが決めるマッチ/u })).toBeNull(),
    );
  },
};

export const マッチの返事より先に戻せなかった: Story = {
  name: "マッチの返事を待たずに「戻す」を押し、「戻す」だけが送れなかった時、残っているマッチが件数に入ること",
  play: async ({ args, canvas, mount }) => {
    const slowMatch = answeredByHand();
    const client = fakeClient({ decide: fn(slowMatch.send), undo: unsent });
    await mount(<SwipeScreen {...args} client={client} />);

    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await slowMatch.sent(1);
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    slowMatch.answers[0]?.arrive({ proposalId: "p1" });

    await screen.findByText("通信できませんでした");
    await expect(
      await canvas.findByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }),
    ).toBeVisible();
  },
};

export const 見送りも取り消しも届かないカード: Story = {
  name: "「ほしい」だけが届き、その後の「戻す」「見送る」がどちらも送れなかった時、「ほしい」に戻ること",
  play: async ({ args, canvas, mount }) => {
    const slowChoice = answeredByHand();
    const client = fakeClient({ decide: fn(slowChoice.send), undo: unsent });
    await mount(<SwipeScreen {...args} client={client} />);

    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
    await slowChoice.sent(1);
    slowChoice.answers[0]?.arrive();
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));
    await slowChoice.sent(2);

    slowChoice.answers[1]?.fail();

    await screen.findByText("送れませんでした。このカードはもう一度出てきます");
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await expect(
      await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
    ).toBeVisible();
  },
};

const removeCamera = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
  );
const cameraLiked = [{ ...card("camera", "フィルムカメラ"), match: null, ended: false }];
export const 前の渡す品から外した返事: Story = {
  name: "渡す品を変えた後に、前の渡す品の「ほしい」から外した返事が届いた時、今の渡す品で同じ品を外せなければ一覧に戻ること",
  args: {
    data: {
      ...meta.args.data,
      deck: { ...deck, cards: deck.cards.slice(1), likes: cameraLiked },
    },
  },
  play: async ({ args, canvas, mount }) => {
    const removals = answeredByHand();
    const deckOfGame = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => deckOfGame.promise), undo: fn(removals.send) });
    await mount(<SwipeScreen {...args} client={client} />);

    await changeOffer("ボードゲーム");
    await waitFor(() => expect(client.deck).toHaveBeenCalledOnce());
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();
    await removeCamera();
    await removals.sent(1);
    deckOfGame.resolve({ ...deck, cards: deck.cards.slice(2), likes: cameraLiked });
    await expectTop("ステンレスケトル");
    removals.answers[0]?.arrive();
    await waitOutDoubleTap();

    await removeCamera();
    await removals.sent(2);
    removals.answers[1]?.fail();

    await screen.findByText("通信できませんでした");
    await expect(
      await screen.findByRole("button", { name: "フィルムカメラを「ほしい」から外す" }),
    ).toBeVisible();
  },
};

export const 前の渡す品に残ったマッチ: Story = {
  ...前の渡す品から外した返事,
  name: "渡す品を変えた後に、前の渡す品の「ほしい」から外した返事が届いてマッチが残った時、受け取り済みのマッチを二重に数えないこと",
  play: async ({ args, canvas, mount }) => {
    const removals = answeredByHand();
    const deckOfGame = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => deckOfGame.promise), undo: fn(removals.send) });
    await mount(<SwipeScreen {...args} client={client} />);

    await changeOffer("ボードゲーム");
    await waitFor(() => expect(client.deck).toHaveBeenCalledOnce());
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();
    await removeCamera();
    await removals.sent(1);
    deckOfGame.resolve({
      ...deck,
      cards: deck.cards.slice(2),
      unansweredPairs: [{ itemId: book.id, targetId: "camera" }],
    });
    await expectTop("ステンレスケトル");

    removals.answers[0]?.arrive({ proposalId: "p1" });

    await screen.findByText("「フィルムカメラ」とのマッチは残っています");
    await expect(
      canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u, hidden: true }),
    ).toBeInTheDocument();
  },
};

export const 渡す品を変える間に外した品: Story = {
  ...前の渡す品から外した返事,
  name: "渡す品を変える間に「ほしい」から外してマッチが消え、消える前の情報が後から届いた時、消えたマッチが件数に入らないこと",
  play: async ({ args, canvas, mount }) => {
    const removals = answeredByHand();
    const beforeRemoval = Promise.withResolvers<Deck>();
    const afterRemoval: Deck = { ...deck, cards: deck.cards.slice(2) };
    const client = fakeClient({
      deck: fn(async () => afterRemoval).mockReturnValueOnce(beforeRemoval.promise),
      undo: fn(removals.send),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await changeOffer("ボードゲーム");
    await waitFor(() => expect(client.deck).toHaveBeenCalledOnce());
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();
    await removeCamera();
    await removals.sent(1);
    removals.answers[0]?.arrive();
    await canvas.findByRole("button", { name: "ほしい 0件", hidden: true });

    beforeRemoval.resolve({
      ...afterRemoval,
      unansweredPairs: [{ itemId: book.id, targetId: "camera" }],
    });

    await expectTop("ステンレスケトル");
    await expect(
      canvas.queryByRole("link", { name: /あなたが決めるマッチ/u, hidden: true }),
    ).toBeNull();
  },
};
