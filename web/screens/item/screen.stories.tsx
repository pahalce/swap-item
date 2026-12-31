import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import type { ItemData, OwnOffer, Relation, Standing } from "../../contract.ts";
import { RequestError } from "../../request-error.ts";
import type { Failure } from "../../request-error.ts";
import { item } from "../matches/fixture.ts";
import { changeOffer, waitOutDoubleTap } from "../swipe/story-kit.ts";
import type { ItemClient } from "./client.ts";
import { ItemScreen } from "./screen.tsx";

const kettle = item("kettle", "ステンレスケトル", "/seed/kettle.jpg");
const untouched: Standing = { stage: "open", wantsYours: false };
const matched: Standing = { stage: "matched", proposalId: "p1", answered: false };

const book = (standing: Standing = untouched): OwnOffer => ({
  ...item("book", "小説の文庫本セット", "/seed/binoculars.jpg"),
  standing,
});
const game = (standing: Standing = untouched): OwnOffer => ({
  ...item("game", "ボードゲーム", "/seed/burner.jpg"),
  standing,
});
const seen = (relation: Relation, unanswered = 0): ItemData => ({
  unanswered,
  opened: { item: kettle, relation },
});
const giving = (first: OwnOffer, ...others: Array<OwnOffer>) =>
  seen({ kind: "dealable", offers: [first, ...others] });
const gone: ItemData = { unanswered: 0, opened: null };

const refuse = (failure: Failure) => async () => {
  throw new RequestError(failure);
};
const answering = (
  like: ItemClient["like"],
  load: ItemClient["load"] = async () => giving(book({ stage: "liked" })),
) => ({ like: fn(like), load: fn(load) });

const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));
const wantButton = () => screen.getByRole("button", { name: "ほしい" });

const meta = {
  title: "品のページ",
  component: ItemScreen,
  args: {
    loaded: giving(book()),
    client: answering(async () => null),
  },
} satisfies Meta<typeof ItemScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

export const 渡す品が1つ: Story = {
  name: "渡せる品が1つの時、選ばずに「ほしい」に入れられ、入ったことと次にすることが分かること",
  play: async ({ args, canvas }) => {
    await expect(canvas.queryByRole("combobox")).toBeNull();

    await userEvent.click(wantButton());

    const result = await canvas.findByRole("heading", { name: "「ほしい」に入っています" });
    await expect(args.client.like).toHaveBeenCalledExactlyOnceWith("book", "kettle");
    await waitFor(() => expect(result).toHaveFocus());
    await expect(canvas.queryByRole("button", { name: "ほしい" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "スワイプで探す" })).toBeVisible();
  },
};

export const 渡す品を選ぶ: Story = {
  name: "渡せる品が複数ある時、品ごとの状態を見て選んだ品で「ほしい」に入れられること",
  args: {
    loaded: giving(book({ stage: "liked" }), game({ stage: "open", wantsYours: true })),
    client: answering(
      async () => null,
      async () => giving(book({ stage: "liked" }), game({ stage: "liked" })),
    ),
  },
  play: async ({ args, canvas }) => {
    await canvas.findByRole("heading", { name: "「ほしい」に入っています" });

    await expect(canvas.getByRole("combobox", { name: "渡す品 小説の文庫本セット" })).toBeVisible();
    await changeOffer(/ボードゲーム.*相手はあなたの品がほしい/u);
    await userEvent.click(await canvas.findByRole("button", { name: "ほしい" }));

    await expect(args.client.like).toHaveBeenCalledExactlyOnceWith("game", "kettle");
    await canvas.findByRole("heading", { name: "「ほしい」に入っています" });
    await expect(canvas.getByRole("combobox", { name: "渡す品 ボードゲーム" })).toBeVisible();
  },
};

export const マッチした: Story = {
  name: "押してマッチした時、すぐ決めるか後で決めるかを選べ、後にしてもページからマッチへ進めること",
  args: {
    loaded: giving(book({ stage: "open", wantsYours: true })),
    client: answering(
      async () => ({ proposalId: "p1" }),
      async () => seen({ kind: "dealable", offers: [book(matched)] }, 1),
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(wantButton());

    const later = await screen.findByRole("button", { name: "あとで決める" });
    await screen.findByRole("heading", { name: "マッチしました" });
    await waitOutDoubleTap();
    await userEvent.click(later);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await expect(canvas.getByRole("link", { name: "交換するか決める" })).toHaveAttribute(
      "href",
      "/items/proposals/p1",
    );
    await waitFor(() =>
      expect(canvas.getByRole("heading", { name: "マッチしています" })).toHaveFocus(),
    );
    await expect(
      canvas.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }),
    ).toBeVisible();
  },
};

export const 二度押し: Story = {
  name: "続けて2回押した時、1回だけ送り、結果のボタンは押されないこと",
  play: async ({ args, canvas }) => {
    const pressed = fn();
    document.addEventListener("click", pressed);
    const want = wantButton();
    await userEvent.dblClick(want);
    const next = await canvas.findByRole("link", { name: "スワイプで探す" });
    pressed.mockClear();

    next.click();

    document.removeEventListener("click", pressed);
    await expect(args.client.like).toHaveBeenCalledOnce();
    await expect(pressed).not.toHaveBeenCalled();
  },
};

const failing = (
  name: string,
  client: Story["args"] & object,
  expectShown: (canvas: Parameters<NonNullable<Story["play"]>>[0]["canvas"]) => Promise<void>,
): Story => ({
  name,
  args: client,
  play: async ({ canvas }) => {
    await userEvent.click(wantButton());

    await expectShown(canvas);
  },
});

export const 送れなかった: Story = failing(
  "「ほしい」を送れなかった時、入っていないと伝え、もう一度押せること",
  { client: answering(refuse("offline"), async () => giving(book())) },
  async (canvas) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("送れませんでした");
    await expect(wantButton()).toBeEnabled();
  },
);

export const 届いたのに返事が来なかった: Story = failing(
  "「ほしい」は届いて返事だけが途切れた時、失敗ではなく、入ったと伝えること",
  { client: answering(refuse("offline")) },
  async (canvas) => {
    await canvas.findByRole("heading", { name: "「ほしい」に入っています" });
    await expect(canvas.queryByText(/送れませんでした/u)).toBeNull();
  },
);

export const 確かめられなかった: Story = failing(
  "送った後に通信が切れた時、入ったとも入っていないとも言い切らないこと",
  { client: answering(refuse("offline"), refuse("offline")) },
  async (canvas) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("確かめられませんでした");
  },
);

export const 入ったが読み直せなかった: Story = failing(
  "「ほしい」に入った後の読み直しだけに失敗した時、入ったと伝えること",
  { client: answering(async () => null, refuse("offline")) },
  async (canvas) => {
    await canvas.findByRole("heading", { name: "「ほしい」に入っています" });
    await expect(canvas.queryByText(/確かめられませんでした/u)).toBeNull();
  },
);

export const マッチしたが読み直せなかった: Story = failing(
  "マッチした後の読み直しだけに失敗した時も、演出を閉じたページからマッチへ進めること",
  { client: answering(async () => ({ proposalId: "p1" }), refuse("offline")) },
  async (canvas) => {
    const later = await screen.findByRole("button", { name: "あとで決める" });
    await waitOutDoubleTap();
    await userEvent.click(later);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await expect(canvas.getByRole("link", { name: "交換するか決める" })).toHaveAttribute(
      "href",
      "/items/proposals/p1",
    );
  },
);

export const 公開して戻った: Story = {
  name: "ほかのアプリで渡す品を公開して戻った時、開き直さなくても「ほしい」を押せること",
  args: {
    loaded: seen({ kind: "nothing_to_give", unpublished: true }),
    client: answering(
      async () => null,
      async () => giving(book()),
    ),
  },
  play: async ({ canvas }) => {
    await canvas.findByRole("heading", { name: "渡す品が非公開です" });

    comeBack();

    await expect(await canvas.findByRole("button", { name: "ほしい" })).toBeVisible();
  },
};

export const ほかのタブで入れて戻った: Story = {
  name: "「ほしい」にフォーカスを置いたまま、ほかのタブで「ほしい」に入れて戻った時、結果の見出しにフォーカスが移ること",
  play: async ({ canvas }) => {
    wantButton().focus();

    comeBack();

    const result = await canvas.findByRole("heading", { name: "「ほしい」に入っています" });
    await waitFor(() => expect(result).toHaveFocus());
  },
};

export const 変わらずに戻った: Story = {
  name: "結果のリンクにフォーカスを置いたまま戻り、品の状態が変わっていない時、フォーカスが動かないこと",
  args: {
    loaded: giving(book({ stage: "liked" })),
    client: answering(
      async () => null,
      async () => ({ ...giving(book({ stage: "liked" })), unanswered: 1 }),
    ),
  },
  play: async ({ canvas }) => {
    const next = canvas.getByRole("link", { name: "スワイプで探す" });
    next.focus();

    comeBack();

    await canvas.findByRole("link", { name: /あなたが決めるマッチ1件/u });
    await expect(next).toHaveFocus();
  },
};

export const ほかの場所を操作中に戻った: Story = {
  name: "ほかの場所にフォーカスを置いたまま、ほかのタブで「ほしい」に入れて戻った時、フォーカスが動かないこと",
  play: async ({ canvas }) => {
    const elsewhere = canvas.getByRole("link", { name: "さがす" });
    elsewhere.focus();

    comeBack();

    await canvas.findByRole("heading", { name: "「ほしい」に入っています" });
    await expect(elsewhere).toHaveFocus();
  },
};

export const 品の公開が終わっていた: Story = failing(
  "開いている間に品の公開が終わった時、もう見られないと伝えること",
  { client: answering(refuse("unavailable"), async () => gone) },
  async (canvas) => {
    const title = await canvas.findByRole("heading", { name: "この品は見られません" });
    await waitFor(() => expect(title).toHaveFocus());
  },
);

export const 渡す品を出せなくなっていた: Story = failing(
  "開いている間に選んだ渡す品を出せなくなった時、そう伝え、残りの品で選び直せること",
  {
    loaded: giving(book(), game()),
    client: answering(refuse("no_offer"), async () => giving(game())),
  },
  async (canvas) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("もう交換に出せません");
    await expect(canvas.getByText("ボードゲーム")).toBeVisible();
    await expect(wantButton()).toBeEnabled();
  },
);

export const もうマッチしないと分かった: Story = failing(
  "ほかの端末で「交換しない」と決めた後に押した時、相手を待っているとは伝えないこと",
  {
    client: answering(
      async () => null,
      async () => giving(book({ stage: "declined" })),
    ),
  },
  async (canvas) => {
    await canvas.findByRole("heading", { name: "この2品は、もうマッチしません" });
  },
);

export const ログインが切れていた: Story = failing(
  "ログインが切れていた時、そう伝え、ログインへ進めること",
  { client: answering(refuse("signed_out"), refuse("signed_out")) },
  async (canvas) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "ログインの有効期限が切れました",
    );
    await expect(canvas.getByRole("button", { name: "ログイン" })).toBeVisible();
  },
);

const showing = (
  name: string,
  loaded: ItemData,
  { title, link, href }: { title: string; link: string; href: string },
): Story => ({
  name,
  args: { loaded },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: title })).toBeVisible();
    await expect(canvas.getByRole("link", { name: link })).toHaveAttribute("href", href);
    await expect(canvas.queryByRole("button", { name: "ほしい" })).toBeNull();
  },
});

export const マッチ中: Story = showing(
  "マッチしている品を開いた時、そのマッチへ進めること",
  giving(book(matched)),
  { title: "マッチしています", link: "交換するか決める", href: "/items/proposals/p1" },
);
export const 返事待ち: Story = showing(
  "自分だけが「交換する」と決めた品を開いた時、相手の返事待ちだと分かること",
  giving(book({ ...matched, answered: true })),
  { title: "相手の返事待ちです", link: "マッチを見る", href: "/items/proposals/p1" },
);
export const 終わった組: Story = showing(
  "「交換しない」で終わった品を開いた時、もうマッチしないと分かること",
  giving(book({ stage: "declined" })),
  {
    title: "この2品は、もうマッチしません",
    link: "スワイプで探す",
    href: "/items/swipe?item=book",
  },
);
export const 成立した: Story = showing(
  "交換が成立した品を開いた時、成立したと分かること",
  seen({ kind: "exchanged", proposalId: "p1" }),
  { title: "交換が成立しました", link: "マッチを見る", href: "/items/proposals/p1" },
);
export const 渡す品がない: Story = showing(
  "渡せる品がない時、まず出品が要ると分かること",
  seen({ kind: "nothing_to_give", unpublished: false }),
  { title: "まず、渡す品を登録しましょう", link: "使い方を見る", href: "/guide" },
);
export const 渡す品が非公開: Story = showing(
  "登録した品が非公開だけの時、公開が要ると分かること",
  seen({ kind: "nothing_to_give", unpublished: true }),
  { title: "渡す品が非公開です", link: "自分の品を見る", href: "/items/mine" },
);

export const 自分の品: Story = {
  name: "自分の品を開いた時、「ほしい」が出ないこと",
  args: { loaded: seen({ kind: "mine" }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "ステンレスケトル" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "ほしい" })).toBeNull();
  },
};
