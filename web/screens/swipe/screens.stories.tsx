import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { SwipeScreen } from "./screen.tsx";
import type { DealtCard, Deck } from "../../contract.ts";
import {
  book,
  card,
  cards,
  changeOffer,
  deck,
  expectTop,
  fakeClient,
  game,
  lineHeightRatio,
  matchAndDecideLater,
  swipeStory,
  throwCard,
  topCard,
  waitOutDoubleTap,
} from "./story-kit.ts";

const meta = {
  title: "スワイプ/表示と案内",
  component: SwipeScreen,
  ...swipeStory,
} satisfies Meta<typeof SwipeScreen>;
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

const inSheet = (name: string) =>
  within(screen.getByRole("dialog", { name: "フィルムカメラ" })).getByRole("button", { name });
export const 開き直した詳細: Story = {
  name: "詳細を閉じてすぐ開き直した時、続きの押下で「ほしい」が決まらず、その後は決められること",
  play: async ({ canvas }) => {
    const details = canvas.getByRole("button", { name: "詳細" });
    await userEvent.click(details);
    await waitOutDoubleTap();
    await userEvent.click(inSheet("閉じる"));
    await userEvent.click(details);

    await userEvent.click(inSheet("ほしい"));

    await waitOutDoubleTap();
    await expectTop("フィルムカメラ");
    await userEvent.click(inSheet("ほしい"));
    await expectTop("双眼鏡");
  },
};

export const 開いた直後の一覧: Story = {
  name: "「ほしい」の件数を押した続きで一覧の「閉じる」を押した時、一覧が閉じず、その後は閉じられること",
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 0件" }));
    const close = within(await screen.findByRole("dialog", { name: "ほしい品" })).getByRole(
      "button",
      { name: "閉じる" },
    );

    await userEvent.click(close);

    await waitOutDoubleTap();
    await expect(screen.getByRole("dialog", { name: "ほしい品" })).toBeVisible();
    await userEvent.click(close);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

const tapOutside = () => userEvent.pointer({ keys: "[TouchA]", target: document.body });
export const 一覧の外への二度押し: Story = {
  name: "「ほしい」の一覧が開いた直後に、二度押しの2回目が一覧の外に当たった時、開いたままでフォーカスも中に残り、その後は閉じられて開いたボタンに戻ること",
  play: async ({ canvas }) => {
    const count = canvas.getByRole("button", { name: "ほしい 0件" });
    await userEvent.click(count);
    const list = await screen.findByRole("dialog", { name: "ほしい品" });
    await waitFor(() => expect(list).toHaveFocus());

    await tapOutside();

    await waitOutDoubleTap();
    await expect(list).toBeVisible();
    await expect(list.contains(document.activeElement)).toBe(true);
    await tapOutside();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(count).toHaveFocus();
  },
};

export const 直接の相手: Story = {
  name: "相手も自分の品をほしい時、2つの品が入れ替わる画面が出て、交換するか決めに行くか、あとで決めるか選べること",
  args: { client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }) },
  play: async () => {
    await throwCard(160);

    const dialog = await screen.findByRole("dialog", { name: "マッチしました" });
    await expect(dialog).toHaveTextContent("交換するか決めましょう");
    await expect(within(dialog).getByRole("link", { name: "交換するか決める" })).toHaveAttribute(
      "href",
      "/items/proposals/p1",
    );
    await waitOutDoubleTap();
    await userEvent.click(within(dialog).getByRole("button", { name: "あとで決める" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectTop("双眼鏡");
  },
};

export const マッチした品名の行の高さ: Story = {
  name: "マッチした時、2つの品名の行の高さが、文字の1.5倍であること",
  args: { client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }) },
  play: async () => {
    await throwCard(160);

    const dialog = within(await screen.findByRole("dialog", { name: "マッチしました" }));
    await expect(lineHeightRatio(dialog.getByText("フィルムカメラ"))).toBeCloseTo(1.5);
    await expect(lineHeightRatio(dialog.getByText("小説の文庫本セット"))).toBeCloseTo(1.5);
  },
};

export const 連打中のマッチ: Story = {
  name: "「ほしい」を連打していてマッチした時、続きの押下でマッチの画面が閉じないこと",
  args: { client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }) },
  play: async () => {
    await throwCard(160);
    const later = await screen.findByRole("button", { name: "あとで決める" });

    await userEvent.click(later);

    await waitFor(() => expect(later).toBeVisible());
    await expect(screen.getByRole("dialog", { name: "マッチしました" })).toBeInTheDocument();
  },
};

const pressLater = async () =>
  userEvent.click(await screen.findByRole("button", { name: "あとで決める" }));
export const 続けて届いたマッチ: Story = {
  name: "マッチの知らせが2件続く時、1件目の「あとで決める」を二度押ししても2件目が残り、その後は閉じられること",
  play: async ({ args, mount }) => {
    const bothThrown = Promise.withResolvers<void>();
    const client = fakeClient({
      decide: fn(async ({ targetId }) => {
        await bothThrown.promise;
        return { proposalId: `with-${targetId}` };
      }),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await throwCard(160);
    await expectTop("双眼鏡");
    await throwCard(160);
    await expectTop("ステンレスケトル");
    bothThrown.resolve();
    await expect(await screen.findByRole("dialog")).toHaveTextContent("フィルムカメラ");
    await waitOutDoubleTap();

    await pressLater();
    await pressLater();

    await waitOutDoubleTap();
    const second = screen.getByRole("dialog", { name: "マッチしました" });
    await expect(second).toHaveTextContent("双眼鏡");
    await expect(second).toBeVisible();
    await pressLater();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

export const マッチを後で決める: Story = {
  name: "マッチを後で決めることにした時、メニューの件数と「ほしい品」の両方から戻れること",
  args: {
    client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }),
    data: {
      ...meta.args.data,
      deck: {
        ...deck,
        cards: cards.slice(1),
        unansweredPairs: [{ itemId: game.id, targetId: "camera" }],
      },
    },
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    const later = await screen.findByRole("button", { name: "あとで決める" });
    await waitOutDoubleTap();
    await userEvent.click(later);

    await expect(
      canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ2件/u }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await expect(
      await screen.findByRole("link", { name: "双眼鏡とのマッチを見る" }),
    ).toHaveAttribute("href", "/items/proposals/p1");
    await expect(screen.queryByRole("button", { name: /から外す/u })).toBeNull();
  },
};

export const 戻してもマッチが残る: Story = {
  name: "マッチした品を戻しても、相手が返事をしていてマッチが残る時、そのことと行き先が分かること",
  args: {
    client: fakeClient({
      decide: fn(async () => ({ proposalId: "p1" })),
      undo: fn(async () => ({ proposalId: "p1" })),
    }),
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(1) } },
  },
  play: async ({ canvas }) => {
    await matchAndDecideLater();

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await screen.findByText("「双眼鏡」とのマッチは残っています");
    await expect(screen.getByRole("button", { name: "見る" })).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();
  },
};

export const 戻した品を見送り直す: Story = {
  name: "マッチが残った品を見送り、その見送りも戻した時、残ったマッチが件数から消えないこと",
  args: {
    client: fakeClient({
      decide: fn(async () => ({ proposalId: "p1" })),
      undo: fn(async ({ decision }) => (decision === "like" ? { proposalId: "p1" } : null)),
    }),
  },
  play: async ({ args, canvas }) => {
    await matchAndDecideLater();
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));
    await canvas.findByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u });

    await userEvent.click(canvas.getByRole("button", { name: "見送る" }));
    await expectTop("双眼鏡");
    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await waitFor(() => expect(args.client.undo).toHaveBeenCalledTimes(2));
    await expect(
      canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }),
    ).toBeVisible();
  },
};

const cameraForBook = { itemId: book.id, targetId: "camera" };
const matchedWithTwoOffers = {
  args: {
    client: fakeClient({
      deck: fn(async () => ({ ...deck, unansweredPairs: [cameraForBook] })),
      decide: fn(async ({ itemId }) => ({ proposalId: `p-${itemId}` })),
    }),
  },
  play: async ({ canvas }) => {
    await matchAndDecideLater();
    await changeOffer("ボードゲーム");
    await expectTop("フィルムカメラ");
    await matchAndDecideLater();
  },
} satisfies Story;

export const 渡す品2つとのマッチ: Story = {
  ...matchedWithTwoOffers,
  name: "同じ品が渡す品2つとマッチした時、決めるマッチが2件になること",
  play: async (context) => {
    await matchedWithTwoOffers.play(context);

    await expect(
      context.canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ2件/u }),
    ).toBeVisible();
  },
};

export const 渡す品2つの片方を戻す: Story = {
  ...matchedWithTwoOffers,
  name: "同じ品が渡す品2つとマッチした後で片方を戻した時、もう片方のマッチが件数に残ること",
  play: async (context) => {
    const { canvas } = context;
    await matchedWithTwoOffers.play(context);

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await expect(
      await canvas.findByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }),
    ).toBeVisible();
  },
};

export const 断られて終わったマッチ: Story = {
  name: "マッチした後に相手が断り、渡す品を変えた時、終わったマッチが件数から外れること",
  args: {
    client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }),
  },
  play: async ({ canvas }) => {
    await matchAndDecideLater();
    await canvas.findByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u });

    await changeOffer("ボードゲーム");

    await waitFor(() =>
      expect(canvas.queryByRole("link", { name: /あなたが決めるマッチ/u })).toBeNull(),
    );
  },
};

export const 外してもマッチが残る: Story = {
  name: "「ほしい」から外す間に相手とマッチしていた時、残ったマッチが件数に入り、一覧に戻ること",
  args: {
    client: fakeClient({ undo: fn(async () => ({ proposalId: "p1" })) }),
    data: {
      offers: [book],
      unpublished: 0,

      offerId: book.id,
      deck: { ...deck, likes: [{ ...game, match: null, ended: false }] },
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();

    await userEvent.click(await screen.findByRole("button", { name: /から外す/u }));

    await screen.findByText("「ボードゲーム」とのマッチは残っています");
    await screen.findByRole("link", { name: "ボードゲームとのマッチを見る" });
    await waitFor(() =>
      expect(
        canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u, hidden: true }),
      ).toBeInTheDocument(),
    );
  },
};

export const ページの見出し: Story = {
  name: "カードがある時、読み上げで画面の目的が分かる見出しがあること",
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("スワイプで探す");
  },
};

export const フォーカスの行き先: Story = {
  name: "キーボードで選び終えた時、フォーカスが消えずに案内へ移ること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 1) } },
  },
  play: async ({ canvas }) => {
    canvas.getByRole("button", { name: "詳細" }).focus();

    await userEvent.keyboard("{ArrowRight}");

    await waitFor(() =>
      expect(canvas.getByRole("heading", { name: "全部見ました" })).toHaveFocus(),
    );
  },
};

export const 相手がほしいカード: Story = {
  name: "相手が自分の品を「ほしい」に入れている時だけ、カードでそのことが分かること",
  play: async () => {
    const wantsYours = "相手はあなたの品がほしい";
    await expect(within(topCard()).getByText(wantsYours)).toBeVisible();

    await throwCard(-160);
    await throwCard(-160);

    await expectTop("ステンレスケトル");
    await expect(within(topCard()).queryByText(wantsYours)).toBeNull();
  },
};

export const 相手がほしい印の行の高さ: Story = {
  name: "相手が自分の品をほしい時、そのことを伝える印の行の高さが、文字の1.5倍であること",
  play: async () => {
    const mark = within(topCard()).getByText("相手はあなたの品がほしい");

    await expect(lineHeightRatio(mark)).toBeCloseTo(1.5);
  },
};

export const 詳細から決める: Story = {
  name: "詳細を読んで「ほしい」を押した時、詳細が閉じて「ほしい」に入ること",
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "詳細" }));
    const sheet = await screen.findByRole("dialog", { name: "フィルムカメラ" });
    await waitOutDoubleTap();

    await userEvent.click(within(sheet).getByRole("button", { name: "ほしい" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectTop("双眼鏡");
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();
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
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 1) } },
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
      unpublished: 0,

      offerId: "long",
      deck: {
        ...deck,
        cards: [{ ...card("bad", `👨‍👩‍👧${long}`, "/missing.jpg"), tags: [unbroken, long] }],
      },
    },
    client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }),
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(topCard().querySelector("[data-letter]")).toHaveTextContent(/^👨‍👩‍👧$/u),
    );

    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));

    const close = await screen.findByRole("button", { name: "あとで決める" });
    await waitFor(() => expect(close).toBeVisible());
    const { bottom, right } = close.getBoundingClientRect();
    await expect(bottom).toBeLessThanOrEqual(innerHeight);
    await expect(right).toBeLessThanOrEqual(innerWidth);
  },
};

const filmed = (item: DealtCard) => ({ ...item, video: `/missing-${item.id}.mp4` });
const [filmedCamera, filmedKettle] = [
  filmed(card("camera", "フィルムカメラ", "/seed/camera.jpg")),
  filmed(card("kettle", "ステンレスケトル", "/seed/kettle.jpg")),
];
export const 静止画のある品: Story = {
  name: "動画に静止画がある時、渡す品と「ほしい」の一覧は動画を使わず静止画を出すこと",
  args: {
    data: {
      offers: [filmed(game)],
      unpublished: 0,

      offerId: game.id,
      deck: {
        ...deck,
        likes: [{ ...filmedKettle, match: null, ended: false }],
      },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    const list = await screen.findByRole("dialog", { name: "ほしい品" });

    await expect(list.querySelector("img")).toHaveAttribute("src", "/seed/kettle.jpg");
    await expect(canvasElement.querySelector("img[src='/seed/burner.jpg']")).toBeVisible();
    await expect(document.querySelector("video")).toBeNull();
  },
};

export const 再生できない動画: Story = {
  name: "カードの動画を再生できない時、静止画が出ること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: [filmedCamera] } },
  },
  play: async () => {
    await waitFor(() =>
      expect(topCard().querySelector("img")).toHaveAttribute("src", "/seed/camera.jpg"),
    );
  },
};

const unreadable = filmed(card("lamp", "読めないランプ", "/missing-lamp.jpg"));
export const 動画も静止画も読めない品: Story = {
  name: "動画も静止画も読めない時、カードと「ほしい」の一覧に頭文字が出ること",
  args: {
    data: {
      ...meta.args.data,
      deck: {
        ...deck,
        cards: [unreadable],
        likes: [{ ...unreadable, match: null, ended: false }],
      },
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(topCard().querySelector("[data-letter]")).toHaveTextContent("読"));

    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    const list = await screen.findByRole("dialog", { name: "ほしい品" });

    await waitFor(() => expect(list.querySelector("[data-letter]")).toHaveTextContent("読"));
  },
};

export const 渡す品を変える: Story = {
  name: "渡す品を変えた時、その品のカードに入れ替わること",
  args: {
    client: fakeClient({
      deck: fn(async () => ({
        ...deck,
        cards: cards.slice(2),
        likes: cards.slice(0, 1).map((card) => ({ ...card, match: null, ended: false })),
      })),
    }),
  },
  play: async ({ canvas }) => {
    await changeOffer("ボードゲーム");

    await expectTop("ステンレスケトル");
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 ボードゲーム");
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();

    await userEvent.keyboard("{ArrowRight}");
    await expectTop("アコースティックギター");
  },
};

const openOffers = async () => {
  await userEvent.click(screen.getByRole("combobox"));
  return screen.findByRole("listbox");
};
const expectOffersClosed = () => waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

export const 渡す品の二度押し: Story = {
  name: "渡す品の選択が開いた直後に、二度押しの2回目が別の品に当たった時、渡す品は変わらず開いたままで、その後は選べること",
  play: async ({ canvas }) => {
    const offers = await openOffers();
    const another = within(offers).getByRole("option", { name: "ボードゲーム" });

    await userEvent.click(another);

    await waitOutDoubleTap();
    await waitFor(() => expect(offers).toBeVisible());
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 小説の文庫本セット");
    await userEvent.click(another);
    await expectOffersClosed();
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 ボードゲーム");
  },
};

const staysOpenUntilMeant = async (pressed: () => HTMLElement) => {
  const offers = await openOffers();

  await userEvent.click(pressed());

  await waitOutDoubleTap();
  await waitFor(() => expect(offers).toBeVisible());
  await expect(offers.contains(document.activeElement)).toBe(true);
  await userEvent.click(pressed());
  await expectOffersClosed();
};

export const 渡す品の外への二度押し: Story = {
  name: "渡す品の選択が開いた直後に、二度押しの2回目が選択の外に当たった時、開いたままでフォーカスも中に残り、その後は閉じられること",
  play: () => staysOpenUntilMeant(() => document.body),
};

export const 渡す品のボタンの二度押し: Story = {
  name: "渡す品の選択が開いた直後に、二度押しの2回目が開くボタンに当たった時、開いたままでフォーカスも中に残り、その後は閉じられること",
  play: ({ canvas }) => staysOpenUntilMeant(() => canvas.getByRole("combobox")),
};

export const 渡す品のキーボード操作: Story = {
  name: "渡す品の選択をキーボードで開いて続けて選んだ時、待たずに渡す品が変わること",
  play: async ({ canvas }) => {
    canvas.getByRole("combobox").focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "小説の文庫本セット" })).toHaveFocus(),
    );

    await userEvent.keyboard("{ArrowDown}{Enter}");

    await expectOffersClosed();
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 ボードゲーム");
  },
};

export const 続きが届く: Story = {
  name: "カードが残り少ない時、出したカードを重ねずに続きが足されること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 2), hasMore: true } },
  },
  play: async ({ args }) => {
    await waitFor(() => expect(args.client.deck).toHaveBeenCalled());
    await throwCard(-160);
    await throwCard(-160);

    await expectTop("ステンレスケトル");
  },
};

const seeAgain = "見送った品をもう一度見る";
const clientSeeingAgain = (hasPassed: boolean, changes: Parameters<typeof fakeClient>[0] = {}) => {
  const reset = fn(async () => undefined);
  return fakeClient({
    reset,
    deck: fn(async () => (reset.mock.calls.length ? deck : { ...deck, cards: [], hasPassed })),
    ...changes,
  });
};

export const 見送ってもマッチが残る: Story = {
  name: "最後の品を見送ってもマッチが残り、もう一度見られる品がない時、見直すボタンを出さないこと",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 1) } },
    client: clientSeeingAgain(false, { decide: fn(async () => ({ proposalId: "p1" })) }),
  },
  play: async ({ canvas }) => {
    await throwCard(-160);

    await screen.findByText("「フィルムカメラ」とのマッチは残っています");
    await expect(canvas.getByRole("heading", { name: "全部見ました" })).toBeVisible();
    await waitFor(() =>
      expect(canvas.queryByRole("button", { name: seeAgain, hidden: true })).toBeNull(),
    );
  },
};

export const 見送りが遅れて届く: Story = {
  name: "最後の品の見送りが遅れて届いた時、届いた後の答えで、見直すボタンが出ること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 1) } },
  },
  play: async ({ args, canvas, mount }) => {
    const slowPass = Promise.withResolvers<null>();
    const decide = fn(() => slowPass.promise);
    const client = fakeClient({
      decide,
      deck: fn(async () => ({
        ...deck,
        cards: [],
        hasPassed: decide.mock.settledResults.some(({ type }) => type === "fulfilled"),
      })),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await throwCard(-160);
    await canvas.findByRole("heading", { name: "全部見ました" });

    slowPass.resolve(null);

    await expect(await canvas.findByRole("button", { name: seeAgain })).toBeVisible();
  },
};

export const 見直せるか確かめる間: Story = {
  name: "もう一度見られる品があると後から分かった時、先に出ていた案内の位置が動かないこと",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 1) } },
  },
  play: async ({ args, canvas, mount }) => {
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => slowDeck.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    await throwCard(-160);
    const heading = await canvas.findByRole("heading", { name: "全部見ました" });
    const before = heading.getBoundingClientRect().top;

    slowDeck.resolve({ ...deck, cards: [], hasPassed: true });

    await canvas.findByRole("button", { name: seeAgain });
    await expect(heading.getBoundingClientRect().top).toBe(before);
  },
};

export const 見送り済みの品を外す: Story = {
  name: "ほかの渡す品で見送った品を「ほしい」から外し、もう一度見られるようになった時、見直すボタンが出ること",
  args: {
    data: {
      ...meta.args.data,
      deck: { ...deck, cards: [], likes: [{ ...game, match: null, ended: false }] },
    },
    client: clientSeeingAgain(true),
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: seeAgain })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 1件" }));
    await waitOutDoubleTap();

    await userEvent.click(await screen.findByRole("button", { name: /から外す/u }));

    await waitFor(() =>
      expect(canvas.getByRole("button", { name: seeAgain, hidden: true })).toBeVisible(),
    );
  },
};

export const キーボードで続けて外す: Story = {
  name: "キーボードで「外す」を続けて押した時、早すぎた押下は無視されてもフォーカスが残り、押し直せば外せること",
  args: {
    data: {
      ...meta.args.data,
      deck: { ...deck, likes: cards.map((liked) => ({ ...liked, match: null, ended: false })) },
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ほしい 4件" }));
    await waitOutDoubleTap();
    (await screen.findByRole("button", { name: "双眼鏡を「ほしい」から外す" })).focus();
    await userEvent.keyboard("{Enter}");
    const next = screen.getByRole("button", { name: "ステンレスケトルを「ほしい」から外す" });
    next.focus();

    await userEvent.keyboard("{Enter}");

    await expect(next).toHaveFocus();
    await waitOutDoubleTap();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(next).not.toBeInTheDocument());
    await expect(screen.getAllByRole("button", { name: /から外す/u })).toHaveLength(2);
  },
};

export const 全部見た: Story = {
  name: "全部見た後に見直しを選んだ時、見送った品がまた出ること",
  args: {
    data: { ...meta.args.data, deck: { ...deck, cards: cards.slice(0, 1) } },
    client: clientSeeingAgain(true),
  },
  play: async ({ args, canvas }) => {
    await throwCard(-160);
    await canvas.findByRole("heading", { name: "全部見ました" });

    await userEvent.click(await canvas.findByRole("button", { name: seeAgain }));

    await expectTop("フィルムカメラ");
    await expect(args.client.reset).toHaveBeenCalledOnce();
  },
};

export const 渡す品がない: Story = {
  name: "渡せる品がない時、登録の始め方が表示されること",
  args: { data: { offers: [], unpublished: 0, offerId: null, deck: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "使い方を見る" })).toBeVisible();
  },
};

export const 公開中の品がない: Story = {
  name: "登録した品がすべて非公開の時、公開のしかたが表示されること",
  args: { data: { offers: [], unpublished: 1, offerId: null, deck: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/「登録した品を公開して」と伝える/u)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "自分の品を見る" })).toBeVisible();
  },
};
