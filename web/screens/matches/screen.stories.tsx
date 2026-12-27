import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { MatchesData, Offer } from "../../contract.ts";
import { RequestError } from "../../request-error.ts";
import type { Failure } from "../../request-error.ts";
import { NavigationProvider } from "../../ui/navigation.tsx";
import { lineHeightRatio, waitOutDoubleTap } from "../swipe/story-kit.ts";
import { book, item, offer } from "./fixture.ts";
import { MatchesScreen } from "./screen.tsx";
import { createMatchesStore } from "./store.ts";
import type { MatchesClient } from "./store.ts";

const camera = item("camera", "フィルムカメラ", "/seed/camera.jpg");
const guitar = item("guitar", "アコースティックギター", "/seed/guitar.jpg");
const undecided = offer("undecided");
const invited = offer("invited", { receive: camera, approvals: 1 });
const waiting = offer("waiting", { receive: guitar, decision: "approve", approvals: 1 });
const accepted = offer("accepted", {
  receive: camera,
  status: "accepted",
  decision: "approve",
  approvals: 2,
});
const refused = offer("refused", { status: "declined" });
const lost = offer("lost", { receive: guitar, status: "cancelled" });

const ofStock = (stock: MatchesData["stock"], ...offers: ReadonlyArray<Offer>): MatchesData => ({
  offers: [...offers],
  stock,
});
const having = (...offers: ReadonlyArray<Offer>) => ofStock("ready", ...offers);

const reload = fn();

function Matches({
  data,
  opened,
  answer,
  load,
  onAnswered,
}: {
  data: MatchesData;
  opened: string | null;
  answer: MatchesClient["answer"];
  load?: MatchesClient["load"];
  onAnswered: () => void;
}) {
  const store = createMatchesStore({ answer, load: load ?? (async () => data) });
  return (
    <NavigationProvider
      value={{
        Link: ({ ready: _, children, ...props }) => <a {...props}>{children}</a>,
        go: fn(),
        reload,
      }}
    >
      <MatchesScreen loaded={data} store={store} opened={opened} onAnswered={onAnswered} />
    </NavigationProvider>
  );
}

const meta = {
  title: "マッチ/画面",
  component: Matches,
  args: {
    data: having(undecided),
    opened: null,
    answer: fn(async () => having(accepted)),
    onAnswered: fn(),
  },
} satisfies Meta<typeof Matches>;
export default meta;
type Story = StoryObj<typeof meta>;
type PlayContext = Parameters<NonNullable<Story["play"]>>[0];

const refusing = (failure: Failure) =>
  fn(async () => {
    throw new RequestError(failure);
  });

export const 一覧: Story = {
  name: "いろいろな状態のマッチがある時、自分が決めるものから並び、終わったものは閉じていて写真も読み込まないこと",
  args: { data: having(accepted, waiting, undecided, invited, refused, lost) },
  play: async ({ canvas, canvasElement }) => {
    const headings = canvas.getAllByRole("heading", { level: 2 });
    await expect(headings.map(({ textContent }) => textContent)).toEqual([
      "あなたが決める",
      "相手の返事待ち",
      "成立した交換",
    ]);
    await expect(canvas.getAllByRole("link", { name: /渡す品/u })[0]).toHaveTextContent(
      "あなたの返事で成立フィルムカメラ",
    );
    await expect(canvas.getByLabelText("あなたが決めるマッチ2件")).toBeVisible();

    await userEvent.click(canvas.getByText("終了したマッチ（2件）"));

    await expect(canvas.getByText("相手は交換しないことにしました")).toBeVisible();
    const loadingOf = (id: string) =>
      [...canvasElement.querySelectorAll(`a[href$="/${id}"] img`)].map((el) =>
        el.getAttribute("loading"),
      );
    await expect(loadingOf(undecided.id)).toEqual(["eager", "eager"]);
    await expect(loadingOf(lost.id)).toEqual(["lazy", "lazy"]);
  },
};

const empty = (stock: MatchesData["stock"], label: string, href: string) => ({
  args: { data: ofStock(stock) },
  play: async ({ canvas }: PlayContext) => {
    await expect(canvas.getByRole("heading", { name: "まだマッチはありません" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: label })).toHaveAttribute("href", href);
  },
});
export const 空: Story = {
  name: "マッチがなく、渡す品がある時、スワイプへ進めること",
  ...empty("ready", "スワイプで探す", "/items/swipe"),
};
export const 空で品が非公開: Story = {
  name: "マッチがなく、渡す品がすべて非公開の時、公開しに行けること",
  ...empty("unpublished", "自分の品を見る", "/items/mine"),
};
export const 空で品がない: Story = {
  name: "マッチがなく、渡す品もない時、使い方へ進めること",
  ...empty("none", "使い方を見る", "/guide"),
};

export const 決める: Story = {
  name: "マッチを開いた時、2つの品と、取り消せないことが、決める前に分かること",
  args: { data: having(invited, undecided), opened: invited.id },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "この交換でどうですか？" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "フィルムカメラ" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "小説の文庫本セット" })).toBeVisible();
    await expect(canvas.getByText("相手は「交換する」と決めました")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "返事" })).toHaveTextContent(
      "同じ品のほかのマッチ1件は終わります。一度決めると取り消せません。",
    );
  },
};

const approve = /交換する$/u;
const decline = "交換しない";
async function confirm(canvasElement: HTMLElement, name: string | RegExp) {
  await fireEvent.click(within(canvasElement).getByRole("button", { name }));
  const dialog = await screen.findByRole("dialog");
  await waitOutDoubleTap();
  await userEvent.click(within(dialog).getByRole("button", { name }));
}

const afterAnswer = (next: Offer, title: string, button: string | RegExp) => ({
  args: { opened: undecided.id, answer: fn(async () => having({ ...next, id: undecided.id })) },
  play: async ({ args, canvas, canvasElement }: PlayContext) => {
    await confirm(canvasElement, button);

    await expect(await canvas.findByRole("heading", { name: title })).toHaveFocus();
    await expect(args.answer).toHaveBeenCalledOnce();
    await expect(args.onAnswered).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(
        getComputedStyle(
          canvas.getByRole("heading", { name: title }).parentElement ?? canvasElement,
        ).opacity,
      ).toBe("1"),
    );
  },
});
export const 成立: Story = {
  name: "確認で「交換する」を選んで成立した時、成立したことが分かること",
  ...afterAnswer(accepted, "交換が成立しました", approve),
};
export const 返事待ち: Story = {
  name: "確認で「交換する」を選んで相手がまだの時、返事待ちと分かること",
  ...afterAnswer(waiting, "相手の返事待ちです", approve),
};
export const やめた: Story = {
  name: "確認で「交換しない」を選んだ時、やめたことが分かること",
  ...afterAnswer({ ...refused, decision: "decline" }, "交換しないと決めました", decline),
};

export const くわしく: Story = {
  name: "受け取る品をくわしく見る時、説明の全文とタグが読め、閉じると決める画面に戻ること",
  args: { opened: undecided.id },
  play: async ({ canvas }) => {
    await waitOutDoubleTap();
    await userEvent.click(canvas.getByRole("button", { name: "ステンレスケトルをくわしく見る" }));

    const sheet = await screen.findByRole("dialog", { name: "ステンレスケトル" });
    await expect(sheet).toHaveTextContent("動作を確認しました");
    await expect(within(sheet).getByRole("list", { name: "タグ" })).toBeVisible();

    await waitOutDoubleTap();
    await userEvent.click(within(sheet).getByRole("button", { name: "閉じる" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

export const 二度押し: Story = {
  name: "確認が開いた直後に二度押しの2回目が届いた時、返事を送らないこと",
  args: { opened: undecided.id },
  play: async ({ args, canvas }) => {
    await fireEvent.click(canvas.getByRole("button", { name: approve }));
    const dialog = await screen.findByRole("dialog", { name: "この交換に決めますか？" });

    await userEvent.click(within(dialog).getByRole("button", { name: "交換する" }));

    await expect(args.answer).not.toHaveBeenCalled();
    await waitFor(() => expect(dialog).toBeVisible());
  },
};

export const 送れなかった: Story = {
  name: "返事が届いたか分からない時、送れなかったと決めつけず、もう一度送れること",
  args: { opened: undecided.id, answer: refusing("offline"), load: refusing("offline") },
  play: async ({ canvasElement }) => {
    await confirm(canvasElement, approve);

    const dialog = await screen.findByRole("dialog");
    await expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "届いたか確かめられませんでした",
    );
    await expect(within(dialog).getByRole("button", { name: "交換する" })).toBeEnabled();
  },
};

export const 確認を閉じた後の失敗: Story = {
  name: "送っている間に確認を閉じ、その後で送れなかった時、画面でそのことが分かること",
  args: { opened: undecided.id },
  play: async ({ args, canvas, canvasElement, mount }) => {
    const slowAnswer = Promise.withResolvers<MatchesData>();
    const answer = fn(() => slowAnswer.promise).mockName("answer");
    await mount(<Matches {...args} answer={answer} />);

    await confirm(canvasElement, approve);
    screen.getByRole("dialog").hidePopover();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    slowAnswer.reject(new RequestError("offline"));

    const told = await canvas.findByText(/^送れませんでした/u);
    await expect(told).toBeVisible();
  },
};

const lostReply = refusing("offline");
export const 応答だけ届かなかった: Story = {
  name: "返事は届いたが応答を受け取れなかった時、送り直させず結果を見せること",
  args: {
    opened: undecided.id,
    answer: lostReply,
    load: fn(async () =>
      having(lostReply.mock.calls.length > 0 ? { ...waiting, id: undecided.id } : undecided),
    ),
  },
  play: async ({ canvas, canvasElement }) => {
    await confirm(canvasElement, approve);

    await expect(await canvas.findByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
  },
};

export const ログイン切れ: Story = {
  name: "ログインが切れていた時、通信の失敗と伝えず、ログインへ進ませること",
  args: { opened: undecided.id, answer: refusing("signed_out") },
  play: async ({ canvasElement }) => {
    await confirm(canvasElement, approve);

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    await expect(screen.queryByText(/ませんでした/u)).toBeNull();
  },
};

export const 終わったマッチ: Story = {
  name: "同じ品の別の交換が成立していた時、成立した交換へ進めること",
  args: { data: having(lost, accepted), opened: lost.id },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "ほかの交換が成立しました" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "成立した交換を見る" })).toHaveAttribute(
      "href",
      "/items/proposals/accepted",
    );
  },
};

export const 結果の品名の行の高さ: Story = {
  name: "返事の結果を開いた時、2つの品名の行の高さが、文字の1.5倍であること",
  args: { data: having(accepted), opened: accepted.id },
  play: async ({ canvas }) => {
    const nameUnderPhoto = (name: string) => canvas.getByText(name, { selector: "figcaption" });

    await expect(lineHeightRatio(nameUnderPhoto("フィルムカメラ"))).toBeCloseTo(1.5);
    await expect(lineHeightRatio(nameUnderPhoto("小説の文庫本セット"))).toBeCloseTo(1.5);
  },
};

export const 見つからない: Story = {
  name: "自分のものではないマッチを開いた時、一覧へ戻れること",
  args: { opened: "unknown" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "マッチが見つかりません" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "マッチの一覧" })).toBeVisible();
  },
};

const unbroken = "とても長い名前の品".repeat(12) + "https://example.com/".repeat(6);
export const 長い名前と壊れた写真: Story = {
  name: "名前が長く、写真も読み込めない時、横にはみ出さず、頭文字で品が分かること",
  args: {
    data: having(
      offer("long", {
        give: { ...book, title: unbroken, photo: "/seed/missing.jpg" },
        receive: { ...item("nameless", unbroken, "/seed/missing.jpg"), tags: [unbroken] },
      }),
    ),
    opened: "long",
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getAllByText("と").length).toBeGreaterThan(1));
    const page = document.documentElement;
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
  },
};
