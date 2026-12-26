import "./swipe.css";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { App } from "./app.tsx";
import { RequestError } from "./client.ts";
import type { Client, DealtCard } from "./client.ts";
import { toaster } from "./session.ts";

const card = (id: string, title: string, photo: string | null = null): DealtCard => ({
  id,
  title,
  description: `${title}です。動作を確認しました。`,
  tags: ["雑貨", "美品"],
  photo,
  video: null,
  wantsYours: false,
  wanted: false,
});
const book = card("book", "小説の文庫本セット");
const game = card("game", "ボードゲーム", "/seed/burner.jpg");
const cards = [
  { ...card("camera", "フィルムカメラ", "/seed/camera.jpg"), wantsYours: true, wanted: true },
  { ...card("binoculars", "双眼鏡", "/seed/binoculars.jpg"), wantsYours: true },
  card("kettle", "ステンレスケトル", "/seed/kettle.jpg"),
  card("guitar", "アコースティックギター", "/seed/guitar.jpg"),
];
const deck = { cards, hasMore: false, hasPassed: false, likes: [] };

function fakeClient(changes: Partial<Client> = {}) {
  return {
    deck: fn(async () => deck),
    decide: fn(async () => null),
    undo: fn(async () => null),
    reset: fn(async () => undefined),
    ...changes,
  };
}

const meta = {
  title: "スワイプ",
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

const topCard = () => {
  const el = document.querySelector<HTMLElement>("[data-place=top]");
  if (!el) {
    throw new Error("カードがありません");
  }
  return el;
};
const frame = () => new Promise(requestAnimationFrame);
// Where the point `x`,`y` from the middle of the card is now, compared to a card at rest.
const shiftOf = (el: HTMLElement, x = 0, y = 0) =>
  new DOMMatrix(getComputedStyle(el).transform).transformPoint(new DOMPoint(x, y)).x - x;
const expectTop = (name: string) =>
  waitFor(() => expect(within(topCard()).getByRole("heading")).toHaveTextContent(name));

// A finger moving one step per 60 Hz frame. Events carry their own time, as real input
// does, so a slow machine does not turn a flick into a drag.
async function hold(x: number, steps = 10) {
  const el = topCard();
  const box = el.getBoundingClientRect();
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 3 };
  let at = from.x;
  let time = performance.now();
  const send = (type: string, target: Element) => {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: type === "pointermove" ? -1 : 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: at,
      clientY: from.y,
    });
    Object.defineProperty(event, "timeStamp", { value: time });
    target.dispatchEvent(event);
  };
  const moveTo = async (next: number, count = steps) => {
    const start = at;
    for (let step = 1; step <= count; step++) {
      at = start + ((from.x + next - start) * step) / count;
      time += 16;
      send("pointermove", el);
      await frame();
    }
  };
  send("pointerdown", el);
  await moveTo(x);
  return {
    el,
    moveTo,
    // Still long enough that no speed is left.
    rest() {
      time += 150;
    },
    up: () => send("pointerup", el),
  };
}
const throwCard = async (x: number) => (await hold(x)).up();

export const 最初の画面: Story = {
  name: "開いた時、先頭のカードと渡す品が表示されること",
  play: async ({ canvas }) => {
    await expectTop("フィルムカメラ");
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 小説の文庫本セット");
    await expect(canvas.getByRole("button", { name: "戻す" })).toBeDisabled();
  },
};

export const 指への追従: Story = {
  name: "カードを動かしている時、指と同じだけ動き、しきい値でボタンも反応すること",
  play: async ({ canvas }) => {
    const held = await hold(130);

    // The finger holds the card a third of the way down.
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
  args: { client: fakeClient() },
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
  args: { client: fakeClient() },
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
  args: { client: fakeClient() },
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

    // No frame passes in between, so the card must still be where the finger left it.
    const again = await hold(20, 1);

    await expect(shiftOf(again.el)).toBeGreaterThan(80);
    await again.moveTo(140);
    again.up();
    await expectTop("双眼鏡");
  },
};

export const 続けて投げる: Story = {
  name: "前のカードが飛んでいる間に次を投げた時、両方の選択が届くこと",
  args: { client: fakeClient() },
  play: async ({ args }) => {
    await throwCard(160);
    await throwCard(-160);

    await expectTop("ステンレスケトル");
    await expect(args.client.decide).toHaveBeenCalledTimes(2);
  },
};

export const ひとつ戻す: Story = {
  name: "戻すボタンを押した時、直前のカードが戻り「ほしい」からも外れること",
  args: { client: fakeClient() },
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

export const 詳細: Story = {
  name: "カードをタップした時、詳細が開くこと",
  play: async () => {
    await userEvent.click(topCard());

    const sheet = await screen.findByRole("dialog", { name: "フィルムカメラ" });
    await expect(sheet).toHaveTextContent("動作を確認しました");
  },
};

export const 直接の相手: Story = {
  name: "相手も希望している時、2つの品が入れ替わる画面が出て、交換するか決めに行くか、あとで決めるか選べること",
  args: { client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }) },
  play: async () => {
    await throwCard(160);

    const dialog = await screen.findByRole("dialog", { name: "マッチしました" });
    await expect(dialog).toHaveTextContent("交換するか決めましょう");
    await expect(within(dialog).getByRole("link", { name: "交換するか決める" })).toHaveAttribute(
      "href",
      "/items/proposals/p1",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "あとで決める" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expectTop("双眼鏡");
  },
};

export const マッチを後で決める: Story = {
  name: "マッチを後で決めることにした時、メニューの件数と「ほしい品」の両方から戻れること",
  args: {
    client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }),
    data: {
      offers: [book],
      drafts: 0,
      unanswered: 1,
      offerId: book.id,
      deck: { ...deck, cards: cards.slice(1) },
    },
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    await userEvent.click(await screen.findByRole("button", { name: "あとで決める" }));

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
    data: {
      offers: [book],
      drafts: 0,
      unanswered: 0,
      offerId: book.id,
      deck: { ...deck, cards: cards.slice(1) },
    },
  },
  play: async ({ canvas }) => {
    await throwCard(160);
    await userEvent.click(await screen.findByRole("button", { name: "あとで決める" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await userEvent.click(canvas.getByRole("button", { name: "戻す" }));

    await screen.findByText("「双眼鏡」とのマッチは残っています");
    await expect(screen.getByRole("button", { name: "見る" })).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();
  },
};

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
    await expect(reasons()).toEqual(["お互いに「ほしい」品です"]);

    await throwCard(-160);
    await expectTop("双眼鏡");
    await expect(reasons()).toEqual(["相手はあなたの品がほしい"]);

    await throwCard(-160);
    await expectTop("ステンレスケトル");
    await expect(reasons()).toEqual([]);
  },
};

export const 詳細から決める: Story = {
  name: "詳細を読んで「ほしい」を押した時、詳細が閉じて「ほしい」に入ること",
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "詳細" }));
    const sheet = await screen.findByRole("dialog", { name: "フィルムカメラ" });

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
    client: fakeClient({ decide: fn(async () => ({ proposalId: "p1" })) }),
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(topCard().querySelector("[data-empty]")).toHaveTextContent(/^👨‍👩‍👧$/u));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);

    await userEvent.click(canvas.getByRole("button", { name: "ほしい" }));

    const close = await screen.findByRole("button", { name: "あとで決める" });
    await waitFor(() => expect(close).toBeVisible());
    const { bottom, right } = close.getBoundingClientRect();
    await expect(bottom).toBeLessThanOrEqual(innerHeight);
    await expect(right).toBeLessThanOrEqual(innerWidth);
  },
};

export const 押さえたまま: Story = {
  name: "カードを押さえている間、キーやボタンで別のカードが動かないこと",
  args: { client: fakeClient() },
  play: async ({ args }) => {
    const held = await hold(0, 1);

    await userEvent.keyboard("{ArrowRight}");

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

export const 渡す品を変える: Story = {
  name: "渡す品を変えた時、その品のカードに入れ替わること",
  args: {
    client: fakeClient({
      deck: fn(async () => ({
        cards: cards.slice(2),
        hasMore: false,
        hasPassed: false,
        likes: cards.slice(0, 1).map((card) => ({ ...card, proposalId: null, ended: false })),
      })),
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "ボードゲーム" }));

    await expectTop("ステンレスケトル");
    await expect(canvas.getByRole("combobox")).toHaveAccessibleName("渡す品 ボードゲーム");
    await expect(canvas.getByRole("button", { name: "ほしい 1件" })).toBeVisible();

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
