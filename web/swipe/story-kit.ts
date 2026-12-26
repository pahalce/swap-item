import { expect, fn, waitFor, within } from "storybook/test";
import type { Client, DealtCard } from "./client.ts";

export const card = (id: string, title: string, photo: string | null = null): DealtCard => ({
  id,
  title,
  description: `${title}です。動作を確認しました。`,
  tags: ["雑貨", "美品"],
  photo,
  video: null,
  participants: null,
  wanted: false,
});
export const book = card("book", "小説の文庫本セット");
export const game = card("game", "ボードゲーム", "/seed/burner.jpg");
export const cards = [
  { ...card("camera", "フィルムカメラ", "/seed/camera.jpg"), participants: 2, wanted: true },
  { ...card("binoculars", "双眼鏡", "/seed/binoculars.jpg"), participants: 3 },
  card("kettle", "ステンレスケトル", "/seed/kettle.jpg"),
  card("guitar", "アコースティックギター", "/seed/guitar.jpg"),
];
export const deck = { cards, hasMore: false, hasPassed: false, likes: [] };

export function fakeClient(changes: Partial<Client> = {}) {
  return {
    deck: fn(async () => deck),
    decide: fn(async () => null),
    undo: fn(async () => undefined),
    reset: fn(async () => undefined),
    ...changes,
  };
}

export const topCard = () => {
  const el = document.querySelector<HTMLElement>("[data-place=top]");
  if (!el) {
    throw new Error("カードがありません");
  }
  return el;
};
const frame = () => new Promise(requestAnimationFrame);
// Where the point `x`,`y` from the middle of the card is now, compared to a card at rest.
export const shiftOf = (el: HTMLElement, x = 0, y = 0) =>
  new DOMMatrix(getComputedStyle(el).transform).transformPoint(new DOMPoint(x, y)).x - x;
export const expectTop = (name: string) =>
  waitFor(() => expect(within(topCard()).getByRole("heading")).toHaveTextContent(name));

// A finger moving one step per 60 Hz frame. Events carry their own time, as real input
// does, so a slow machine does not turn a flick into a drag.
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
export const throwCard = async (x: number) => (await hold(x)).up();
