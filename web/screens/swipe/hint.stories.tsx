import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, fn, screen, spyOn, userEvent, waitFor } from "storybook/test";
import type { Deck } from "../../contract.ts";
import { SwipeScreen } from "./screen.tsx";
import {
  cards,
  changeOffer,
  deck,
  expectTop,
  fakeClient,
  game,
  hold,
  shiftOf,
  swipeStory,
  topCard,
} from "./story-kit.ts";

const { data, client } = swipeStory.args;
const noCards = { ...deck, cards: [] };
const awaitingCards = { ...data, deck: { ...noCards, hasMore: true } };

const meta = {
  title: "スワイプ/初回の見本",
  component: SwipeScreen,
  args: { data, client },
  beforeEach: () => localStorage.clear(),
} satisfies Meta<typeof SwipeScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const clearlyMovedPx = 20;
const movesWithin = (timeout: number) =>
  waitFor(() => expect(shiftOf(topCard())).toBeGreaterThan(clearlyMovedPx), { timeout });
const expectHint = () => movesWithin(5000);
const expectNoHint = () => expect(movesWithin(1500)).rejects.toThrow();

let visits = 0;
const visit = (props: Partial<ComponentProps<typeof SwipeScreen>> = {}) => (
  <SwipeScreen key={++visits} data={data} client={client} {...props} />
);

export const 品を登録する前に開いた人: Story = {
  name: "渡す品がない画面を見た後、品を登録して開き直した時、見本が動くこと",
  play: async ({ mount }) => {
    await mount(visit({ data: { ...data, offers: [], offerId: null, deck: null } }));
    await screen.findByRole("heading", { name: "まず、渡す品を登録しましょう" });

    await mount(visit());

    await expectHint();
  },
};

export const カードが0枚だった人: Story = {
  name: "カードが0枚の画面を見た後、カードが出てから開き直した時、見本が動くこと",
  play: async ({ mount }) => {
    await mount(visit({ data: { ...data, deck: noCards } }));
    await screen.findByRole("heading", { name: "いま見られる品はありません" });

    await mount(visit());

    await expectHint();
  },
};

export const カードが後から届く: Story = {
  name: "開いた時に0枚だったカードが後から届いた時、届いたカードで見本が動くこと",
  args: { data: awaitingCards },
  play: async ({ args, mount }) => {
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => slowDeck.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    await screen.findByRole("heading", { name: "次の品を探しています" });
    await new Promise((resolve) => {
      setTimeout(resolve, 1000);
    });

    slowDeck.resolve(deck);

    await expectHint();
  },
};

export const カードのある品に変える: Story = {
  name: "カードが0枚の品から、カードのある品に変えた時、見本が動くこと",
  args: { data: { ...data, deck: noCards } },
  play: async ({ canvas }) => {
    await changeOffer("ボードゲーム");

    await expectHint();
  },
};

export const 入れ替え待ちのカード: Story = {
  name: "渡す品を変えて待つ間に前の品のカードが届いた時、そのカードでなく、変えた後のカードで見本が動くこと",
  args: { data: awaitingCards },
  play: async ({ args, mount }) => {
    const refill = Promise.withResolvers<Deck>();
    const nextDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({
      deck: fn((offerId: string) => (offerId === game.id ? nextDeck : refill).promise),
    });
    await mount(<SwipeScreen {...args} client={client} />);

    await changeOffer("ボードゲーム");
    refill.resolve(deck);
    await expectTop("フィルムカメラ");
    await expectNoHint();

    nextDeck.resolve({ ...deck, cards: cards.slice(2) });

    await expectTop("ステンレスケトル");
    await expectHint();
  },
};

export const 一覧の裏に届く: Story = {
  name: "「ほしい」の一覧を開いている間に初めてのカードが届いた時、裏では動かず、開き直した時に見本が動くこと",
  args: { data: awaitingCards },
  play: async ({ args, canvas, mount }) => {
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => slowDeck.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    await userEvent.click(canvas.getByRole("button", { name: "ほしい 0件" }));
    await screen.findByRole("dialog", { name: "ほしい品" });
    slowDeck.resolve(deck);
    await expectTop("フィルムカメラ");
    await expectNoHint();

    await mount(visit());

    await expectHint();
  },
};

export const すぐに決めた人: Story = {
  name: "見本が動く前に1枚目を決めた時、次のカードで見本が動くこと",
  args: { data: awaitingCards },
  play: async ({ args, mount }) => {
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => slowDeck.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    slowDeck.resolve(deck);
    await expectTop("フィルムカメラ");

    await userEvent.keyboard("{ArrowRight}");

    await expectTop("双眼鏡");
    await expectHint();
  },
};

export const 押さえていた人: Story = {
  name: "見本が動く前からカードを押さえていた時、指の下では動かず、開き直した時に見本が動くこと",
  args: { data: awaitingCards },
  play: async ({ args, mount }) => {
    const slowDeck = Promise.withResolvers<Deck>();
    const client = fakeClient({ deck: fn(() => slowDeck.promise) });
    await mount(<SwipeScreen {...args} client={client} />);

    slowDeck.resolve(deck);
    await expectTop("フィルムカメラ");
    const held = await hold(0, 1);
    await expectNoHint();
    held.up();

    await mount(visit());

    await expectHint();
  },
};

const longerThanWholeHintMs = 1700;
const freezeScreen = () => {
  const until = performance.now() + longerThanWholeHintMs;
  let now = 0;
  while (now < until) {
    now = performance.now();
  }
};
export const 動く直前に固まった画面: Story = {
  name: "見本が動く直前に画面がしばらく固まった時、固まった後に見本が動くこと",
  args: {
    hint: () => {
      setTimeout(freezeScreen);
      return true;
    },
  },
  play: async () => {
    await expectHint();
  },
};

export const 二度目の人: Story = {
  name: "見本が動いた後に開き直した時、見本がもう動かないこと",
  play: async ({ mount }) => {
    await mount(visit());
    await expectHint();

    await mount(visit());

    await expectNoHint();
  },
};

export const 視差効果を減らしていた人: Story = {
  name: "「視差効果を減らす」で見本が動かなかった人が、設定を切って開き直した時、見本が動くこと",
  play: async ({ mount }) => {
    const { matchMedia } = window;
    const reduced = spyOn(window, "matchMedia").mockImplementation((query) =>
      matchMedia.call(window, query.includes("prefers-reduced-motion") ? "all" : query),
    );
    await mount(visit());
    await expectNoHint();
    reduced.mockRestore();

    await mount(visit());

    await expectHint();
  },
};
