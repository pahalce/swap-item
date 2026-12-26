import "./swipe.css";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { App } from "./app.tsx";
import { toaster } from "./session.ts";
import {
  book,
  card,
  cards,
  deck,
  expectTop,
  fakeClient,
  game,
  throwCard,
  topCard,
} from "./story-kit.ts";

const meta = {
  title: "スワイプ/表示と案内",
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

export const 最初の画面: Story = {
  name: "開いた時、先頭のカードと渡す品が表示されること",
  play: async ({ canvas }) => {
    await expectTop("フィルムカメラ");
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 小説の文庫本セット");
    await expect(canvas.getByRole("button", { name: "戻す" })).toBeDisabled();
  },
};

export const 詳細: Story = {
  name: "カードをタップした時、詳細が開くこと",
  play: async () => {
    await userEvent.click(topCard());

    const sheet = await screen.findByRole("dialog", { name: "フィルムカメラ" });
    await expect(sheet).toHaveTextContent("動作を確認しました");
  },
};

export const 直接の相手: Story = {
  name: "相手も希望している時、2つの品が入れ替わる画面が出て、閉じると続けられること",
  args: { client: fakeClient({ decide: fn(async () => ({ participants: 2 })) }) },
  play: async () => {
    await throwCard(160);

    const dialog = await screen.findByRole("dialog", { name: "交換できそうです" });
    await expect(dialog).toHaveTextContent("全員が承認すると成立します");
    await userEvent.click(within(dialog).getByRole("button", { name: "続ける" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectTop("双眼鏡");
  },
};

export const 輪でつながる: Story = {
  name: "3人の希望が輪になった時、人数が表示されること",
  args: { client: fakeClient({ decide: fn(async () => ({ participants: 3 })) }) },
  play: async () => {
    await throwCard(160);

    await screen.findByRole("dialog", { name: "3人で交換できそうです" });
  },
};

export const フォーカスの行き先: Story = {
  name: "キーボードで選び終えた時、フォーカスが消えずに案内へ移ること",
  args: {
    data: {
      offers: [book],
      drafts: 0,
      unanswered: 0,
      offerId: book.id,
      deck: { ...deck, cards: cards.slice(0, 1) },
    },
  },
  play: async ({ canvas }) => {
    canvas.getByRole("button", { name: "詳細" }).focus();

    await userEvent.keyboard("{ArrowRight}");

    await waitFor(() =>
      expect(canvas.getByRole("heading", { name: "全部見ました" })).toHaveFocus(),
    );
  },
};

const reasons = () => [...topCard().querySelectorAll("[data-reason]")].map((el) => el.textContent);
export const カードの理由: Story = {
  name: "つながり方が異なるカードの時、それぞれの理由が出て、理由がなければ何も出ないこと",
  play: async () => {
    await expect(reasons()).toEqual(["お互いの希望が合っています"]);

    await throwCard(-160);
    await expectTop("双眼鏡");
    await expect(reasons()).toEqual(["3人で交換がつながります"]);

    await throwCard(-160);
    await expectTop("ステンレスケトル");
    await expect(reasons()).toEqual([]);
  },
};

export const 詳細から決める: Story = {
  name: "詳細を読んで「交換したい」を押した時、詳細が閉じて候補に入ること",
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "詳細" }));
    const sheet = await screen.findByRole("dialog", { name: "フィルムカメラ" });

    await userEvent.click(within(sheet).getByRole("button", { name: "交換したい" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectTop("双眼鏡");
    await expect(canvas.getByRole("button", { name: "交換候補 1件" })).toBeVisible();
  },
};

export const 最初のカードまで戻す: Story = {
  name: "キーボードで戻すボタンを押して最初のカードに戻った時、フォーカスが消えないこと",
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));
    canvas.getByRole("button", { name: "戻す" }).focus();

    await userEvent.keyboard("{Enter}");

    await expectTop("フィルムカメラ");
    await waitFor(() => expect(canvas.getByRole("button", { name: "見送る" })).toHaveFocus());
  },
};

export const 見送りがない: Story = {
  name: "見送った品がないまま全部見た時、見直すボタンを出さないこと",
  args: {
    data: {
      offers: [book],
      drafts: 0,
      unanswered: 0,
      offerId: book.id,
      deck: { ...deck, cards: cards.slice(0, 1) },
    },
  },
  play: async ({ canvas }) => {
    await throwCard(160);

    await canvas.findByRole("heading", { name: "全部見ました" });
    await expect(canvas.queryByRole("button", { name: "見送った品をもう一度見る" })).toBeNull();
  },
};

const long = "とても長い名前の品".repeat(13);
const unbroken = "LongNameWithoutSpaces".repeat(6);
export const 長い文字と壊れた画像: Story = {
  name: "名前が上限まで長く画像も読めない時、画面からはみ出さず代わりの絵が出ること",
  args: {
    data: {
      offers: [card("long", unbroken)],
      drafts: 0,
      unanswered: 0,
      offerId: "long",
      deck: {
        ...deck,
        cards: [{ ...card("bad", `👨‍👩‍👧${long}`, "/missing.jpg"), tags: [unbroken, long] }],
      },
    },
    client: fakeClient({ decide: fn(async () => ({ participants: 2 })) }),
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(topCard().querySelector("[data-empty]")).toHaveTextContent(/^👨‍👩‍👧$/u));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);

    await userEvent.click(canvas.getByRole("button", { name: "交換したい" }));

    const close = await screen.findByRole("button", { name: "続ける" });
    await waitFor(() => expect(close).toBeVisible());
    const { bottom, right } = close.getBoundingClientRect();
    await expect(bottom).toBeLessThanOrEqual(innerHeight);
    await expect(right).toBeLessThanOrEqual(innerWidth);
  },
};

export const 渡す品を変える: Story = {
  name: "渡す品を変えた時、その品のカードに入れ替わること",
  args: {
    client: fakeClient({
      deck: fn(async () => ({
        cards: cards.slice(2),
        hasMore: false,
        hasPassed: false,
        likes: cards.slice(0, 1),
      })),
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "ボードゲーム" }));

    await expectTop("ステンレスケトル");
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 ボードゲーム");
    await expect(canvas.getByRole("button", { name: "交換候補 1件" })).toBeVisible();

    // The picker has the focus, and the keys of the deck still work.
    await userEvent.keyboard("{ArrowRight}");
    await expectTop("アコースティックギター");
  },
};

export const 続きが届く: Story = {
  name: "カードが残り少ない時、出したカードを重ねずに続きが足されること",
  args: {
    data: {
      offers: [book],
      drafts: 0,
      unanswered: 0,
      offerId: book.id,
      deck: { cards: cards.slice(0, 2), hasMore: true, hasPassed: false, likes: [] },
    },
    client: fakeClient(),
  },
  play: async ({ args }) => {
    await waitFor(() => expect(args.client.deck).toHaveBeenCalled());
    await throwCard(-160);
    await throwCard(-160);

    await expectTop("ステンレスケトル");
  },
};

export const 全部見た: Story = {
  name: "全部見た後に見直しを選んだ時、見送った品がまた出ること",
  args: {
    data: {
      offers: [book],
      drafts: 0,
      unanswered: 0,
      offerId: book.id,
      deck: { ...deck, cards: cards.slice(0, 1) },
    },
    client: fakeClient(),
  },
  play: async ({ args, canvas }) => {
    await throwCard(-160);
    await canvas.findByRole("heading", { name: "全部見ました" });

    await userEvent.click(canvas.getByRole("button", { name: "見送った品をもう一度見る" }));

    await expectTop("フィルムカメラ");
    await expect(args.client.reset).toHaveBeenCalledOnce();
  },
};

export const 渡す品がない: Story = {
  name: "渡せる品がない時、登録の始め方が表示されること",
  args: { data: { offers: [], drafts: 0, unanswered: 0, offerId: null, deck: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "使い方を見る" })).toBeVisible();
  },
};
