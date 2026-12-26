import "./swipe.css";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { App } from "./app.tsx";
import { RequestError } from "./client.ts";
import { toaster } from "./session.ts";
import {
  book,
  deck,
  expectTop,
  fakeClient,
  game,
  shiftOf,
  throwCard,
  topCard,
} from "./story-kit.ts";

const meta = {
  title: "スワイプ/送信の失敗",
  component: App,
  beforeEach: () => () => toaster.dismiss(),
  args: {
    data: { offers: [book, game], drafts: 0, unanswered: 0, offerId: book.id, deck },
    client: fakeClient(),
    hint: (): boolean => false,
  },
} satisfies Meta<typeof App>;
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
    client: fakeClient({
      undo: fn(async () => {
        throw new RequestError("offline");
      }),
    }),
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい 1件" }));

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
    client: fakeClient({
      decide: fn(async () => {
        throw new RequestError("no_offer");
      }),
    }),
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
    client: fakeClient({
      decide: fn(async () => {
        throw new RequestError("offline");
      }),
    }),
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    await screen.findByText("送れませんでした。このカードはもう一度出てきます");

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await expectTop("フィルムカメラ");
    await expect(
      [...document.querySelectorAll("[data-stage] h2")].filter(
        ({ textContent }) => textContent === "フィルムカメラ",
      ),
    ).toHaveLength(1);
  },
};

function failsOnce() {
  let failed = false;
  return async () => {
    if (!failed) {
      failed = true;
      throw new RequestError("offline");
    }
    return null;
  };
}
export const 出し直したカードを戻す: Story = {
  name: "もう一度出たカードを選んでから戻した時、そのカードが手元に戻り操作できること",
  args: {
    client: fakeClient({ decide: fn(failsOnce()) }),
  },
  play: async ({ canvas }) => {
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

function answeredByHand() {
  const answers: Array<{ arrive: () => void; fail: () => void }> = [];
  return {
    answers,
    decide: () =>
      new Promise<null>((resolve, reject) => {
        answers.push({
          arrive: () => resolve(null),
          fail: () => reject(new RequestError("offline")),
        });
      }),
  };
}
const slow = answeredByHand();
export const 二度送れなかったカード: Story = {
  name: "2枚とも送れず、1枚だけ選び直した後に残りがまた送れなかった時、そのカードをまたスワイプできること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: deck.cards.slice(0, 2) } },
    client: fakeClient({ decide: fn(slow.decide) }),
  },
  beforeEach: () => {
    slow.answers.length = 0;
  },
  play: async ({ canvas }) => {
    const want = async () => {
      const sent = slow.answers.length;
      await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));
      await waitFor(() => expect(slow.answers).toHaveLength(sent + 1));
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
