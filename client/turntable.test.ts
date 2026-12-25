// @vitest-environment jsdom
import { checkPattern, checkServer, mount } from "@ui-sdk/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { turntable } from "./turntable.ts";
import type { Decision, Phase } from "./turntable.ts";

const markup = `<root aria-label="交換"><stage aria-label="テーブル">品</stage>
<approve as="button">承認</approve><decline as="button">見送る</decline><message></message></root>`;

function setup(answer: (decision: Decision) => Promise<Phase> = () => Promise.resolve("waiting")) {
  const onAnswer = vi.fn(answer);
  const view = mount(turntable, { seats: 3, onAnswer }, markup);
  const part = (name: "stage" | "approve" | "decline" | "message") => {
    const el = view.part(name);
    if (!el) {
      throw new Error(`Missing ${name}`);
    }
    return el;
  };
  return { view, part, onAnswer };
}
const press = (el: HTMLElement, type: "keydown" | "keyup") =>
  el.dispatchEvent(new KeyboardEvent(type, { key: " ", bubbles: true, cancelable: true }));
async function hold(el: HTMLElement, milliseconds: number) {
  el.focus();
  press(el, "keydown");
  await new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
  press(el, "keyup");
}

beforeEach(() => {
  // Without motion the table lands at once, so each case reads the settled state.
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("交換のテーブル", () => {
  it("スライダーとして使う時、役割・名前・値・キー操作の要件を満たすこと", async () => {
    // Arrange
    const { view, part } = setup();

    // Act / Assert
    await checkPattern(part("stage"), "slider");
    view.unmount();
  });
  it("サーバーで描画する時、ブラウザや時刻に依存しないこと", () => {
    // Act / Assert
    expect(checkServer(turntable, { seats: 3 }, markup)).toContain('data-phase="open"');
  });
  it("回す前に承認ボタンを押した時、回答せずテーブルが回ること", async () => {
    // Arrange
    const { view, part, onAnswer } = setup();

    // Act
    await view.click(part("approve"));

    // Assert
    expect(view.state.turn).toBe(1);
    expect(onAnswer).not.toHaveBeenCalled();
    view.unmount();
  });
  it("届く品を見てから長押しした時、承認が一度だけ送られること", async () => {
    // Arrange
    const { view, part, onAnswer } = setup();
    view.api.turnTable(true);

    // Act
    await hold(part("approve"), 1600);

    // Assert
    expect(onAnswer.mock.calls).toEqual([["approve"]]);
    expect(view.state.phase).toBe("waiting");
    view.unmount();
  });
  it("長押しの途中で離した時、回答せず長押しが必要だと伝えること", async () => {
    // Arrange
    const { view, part, onAnswer } = setup();
    view.api.turnTable(true);

    // Act
    await hold(part("approve"), 300);
    await view.click(part("approve"));

    // Assert
    expect(onAnswer).not.toHaveBeenCalled();
    expect(part("message").textContent).toContain("長押しで承認");
    view.unmount();
  });
  it("長押しできない支援技術で押した時、2回目で承認されること", async () => {
    // Arrange
    const { view, part, onAnswer } = setup();
    view.api.turnTable(true);
    await view.settle();

    // Act
    part("approve").click();
    const first = part("message").textContent;
    const sentAfterFirst = onAnswer.mock.calls.length;
    part("approve").click();
    await view.settle();

    // Assert
    expect(first).toContain("もう一度押すと承認");
    expect(sentAfterFirst).toBe(0);
    expect(onAnswer.mock.calls).toEqual([["approve"]]);
    view.unmount();
  });
  it("回答の送信に失敗した時、理由を示して回答前の状態に戻ること", async () => {
    // Arrange
    const { view, part } = setup(() => Promise.reject(new Error("回答できる提案がありません。")));

    // Act
    await view.api.answer("decline");

    // Assert
    expect(view.state.phase).toBe("open");
    expect(part("message").textContent).toBe("回答できる提案がありません。");
    view.unmount();
  });
});
