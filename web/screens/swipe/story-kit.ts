import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { SwipeClient } from "./client.ts";
import type { DealtCard, Deck } from "../../contract.ts";
import { RequestError } from "../../request-error.ts";
import type { Failure } from "../../request-error.ts";
import { toaster } from "../../ui/toast.tsx";
import { item } from "../matches/fixture.ts";
import type { Mock } from "storybook/test";

export const card = (...of: Parameters<typeof item>): DealtCard => ({
  ...item(...of),
  wantsYours: false,
});
export const book = card("book", "小説の文庫本セット");
export const game = card("game", "ボードゲーム", "/seed/burner.jpg");
export const cards = [
  { ...card("camera", "フィルムカメラ", "/seed/camera.jpg"), wantsYours: true },
  { ...card("binoculars", "双眼鏡", "/seed/binoculars.jpg"), wantsYours: true },
  card("kettle", "ステンレスケトル", "/seed/kettle.jpg"),
  card("guitar", "アコースティックギター", "/seed/guitar.jpg"),
];
export const deck: Deck = {
  cards,
  hasMore: false,
  hasPassed: false,
  likes: [],
  unansweredPairs: [],
};

type MockedClient = { [Call in keyof SwipeClient]: Mock<SwipeClient[Call]> };
export function fakeClient(changes: Partial<MockedClient> = {}): MockedClient {
  const client = {
    deck: fn(async () => deck),
    decide: fn(async () => null),
    undo: fn(async () => null),
    reset: fn(async () => undefined),
    ...changes,
  };
  for (const [call, mock] of Object.entries(client)) {
    mock.mockName(call);
  }
  return client;
}
export const refuse = (failure: Failure) =>
  fn(async () => {
    throw new RequestError(failure);
  });

type Remaining = { proposalId: string } | null;
export function answeredByHand() {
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

export const swipeStory = {
  beforeEach: () => () => toaster.dismiss(),
  args: {
    data: { offers: [book, game], unpublished: 0, offerId: book.id, deck },
    client: fakeClient(),
    hint: (): boolean => false,
  },
};

export const topCard = () => {
  const el = document.querySelector<HTMLElement>("[data-place=top]");
  if (!el) {
    throw new Error("カードがありません");
  }
  return el;
};
const frame = () => new Promise(requestAnimationFrame);
export const shiftOf = (el: HTMLElement, x = 0, y = 0) =>
  new DOMMatrix(getComputedStyle(el).transform).transformPoint(new DOMPoint(x, y)).x - x;
export const expectTop = (name: string) =>
  waitFor(() => expect(within(topCard()).getByRole("heading")).toHaveTextContent(name));

export const lineHeightRatio = (el: HTMLElement) => {
  const { lineHeight, fontSize } = getComputedStyle(el);
  return Number.parseFloat(lineHeight) / Number.parseFloat(fontSize);
};

const longerThanDoubleTapMs = 550;
export const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
export const waitOutDoubleTap = () => pause(longerThanDoubleTapMs);
export async function changeOffer(name: string | RegExp) {
  await userEvent.click(screen.getByRole("combobox"));
  const option = await screen.findByRole("option", { name });
  await waitOutDoubleTap();
  await userEvent.click(option);
}
export async function matchAndDecideLater() {
  await throwCard(160);
  const later = await screen.findByRole("button", { name: "あとで決める" });
  await waitOutDoubleTap();
  await userEvent.click(later);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}
const untilNoSpeedIsLeftMs = 150;
const frameMs = 16;
export async function hold(x: number, steps = 10) {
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
      time += frameMs;
      send("pointermove", el);
      await frame();
    }
  };
  send("pointerdown", el);
  await moveTo(x);
  return {
    el,
    moveTo,
    rest() {
      time += untilNoSpeedIsLeftMs;
    },
    up: () => send("pointerup", el),
  };
}
export const throwCard = async (x: number) => (await hold(x)).up();
