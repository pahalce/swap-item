import { describe, expect, it } from "vite-plus/test";
import { canSend, initialStep, maxSeconds, reachedLimit, reduce } from "./machine.ts";
import type { CaptureEvent, CaptureStep } from "./machine.ts";

const clip = new Blob(["video"], { type: "video/mp4" });
// A Blob whose size is over the 80 MB limit without allocating it.
const oversized = Object.defineProperty(new Blob([]), "size", { value: 80_000_001 });

function after(...events: Array<CaptureEvent>) {
  return events.reduce<CaptureStep>(reduce, initialStep);
}
const recorded: Array<CaptureEvent> = [
  { type: "camera_opened" },
  { type: "recording_started" },
  { type: "clip_ready", clip },
];

describe("撮影から送信までの流れ", () => {
  it("ページを開いた時、カメラの許可を待つ状態から始まること", () => {
    // Act / Assert
    expect(initialStep).toEqual({ step: "opening" });
  });

  it("カメラを開いて撮影し停止した時、撮った動画の確認に進むこと", () => {
    // Act
    const state = after(...recorded);

    // Assert
    expect(state).toEqual({ step: "review", clip, problem: null });
    expect(canSend(state)).toBe(true);
  });

  it("送信が完了した時、完了画面になること", () => {
    // Act
    const state = after(...recorded, { type: "send_started" }, { type: "sent" });

    // Assert
    expect(state).toEqual({ step: "done" });
  });

  it("確認中に撮り直しを選んだ時、カメラを開き直す状態に戻ること", () => {
    // Act
    const state = after(...recorded, { type: "retake" });

    // Assert
    expect(state).toEqual({ step: "opening" });
  });
});

describe("録画時間", () => {
  it("録画中に1秒経過した時、経過秒数が1増えること", () => {
    // Act
    const state = after(
      { type: "camera_opened" },
      { type: "recording_started" },
      { type: "second_passed" },
    );

    // Assert
    expect(state).toEqual({ step: "recording", seconds: 1 });
    expect(reachedLimit(state)).toBe(false);
  });

  it("録画が30秒に達した時、停止すべき状態になり秒数はそれ以上増えないこと", () => {
    // Arrange
    const ticks = Array.from({ length: maxSeconds + 5 }, (): CaptureEvent => ({
      type: "second_passed",
    }));

    // Act
    const state = after({ type: "camera_opened" }, { type: "recording_started" }, ...ticks);

    // Assert
    expect(state).toEqual({ step: "recording", seconds: 30 });
    expect(reachedLimit(state)).toBe(true);
  });
});

describe("カメラを使えない端末", () => {
  it("カメラを開けなかった時、端末のカメラアプリで撮る案内になること", () => {
    // Act
    const state = after({ type: "camera_failed" });

    // Assert
    expect(state).toEqual({ step: "fallback" });
  });

  it("映像は出たが録画を始められなかった時、端末のカメラアプリで撮る案内になること", () => {
    // Act
    const state = after({ type: "camera_opened" }, { type: "camera_failed" });

    // Assert
    expect(state).toEqual({ step: "fallback" });
  });

  it("端末のカメラアプリで撮った動画を選んだ時、確認に進むこと", () => {
    // Act
    const state = after({ type: "camera_failed" }, { type: "clip_ready", clip });

    // Assert
    expect(state).toEqual({ step: "review", clip, problem: null });
  });
});

describe("送れない動画", () => {
  it.each([
    ["80 MBを超える動画", oversized, "too_large"],
    ["中身が空の動画", new Blob([]), "empty"],
  ] as const)("%s を撮った時、送信できず撮り直しだけができること", (_, blob, kind) => {
    // Act
    const state = after({ type: "camera_failed" }, { type: "clip_ready", clip: blob });
    const sending = reduce(state, { type: "send_started" });

    // Assert
    expect(state).toMatchObject({ step: "review", problem: { kind } });
    expect(canSend(state)).toBe(false);
    expect(sending).toBe(state);
  });
});

describe("送信中", () => {
  it("送信の進み具合が届いた時、後戻りせず最大100%までの値として記録されること", () => {
    // Act
    const state = after(
      ...recorded,
      { type: "send_started" },
      { type: "progress", sent: 0.6 },
      { type: "progress", sent: 0.4 },
    );
    const over = reduce(state, { type: "progress", sent: 1.5 });

    // Assert
    expect(state).toEqual({ step: "sending", clip, sent: 0.6 });
    expect(over).toEqual({ step: "sending", clip, sent: 1 });
  });

  it.each([
    ["通信が切れた", { kind: "offline" }],
    [
      "動画が受け付けられなかった",
      { kind: "rejected", message: "MP4・MOV・WebMの動画を選んでください。" },
    ],
  ] as const)("%s 時、同じ動画のまま理由付きで確認に戻り再送できること", (_, problem) => {
    // Act
    const state = after(...recorded, { type: "send_started" }, { type: "send_failed", problem });

    // Assert
    expect(state).toEqual({ step: "review", clip, problem });
    expect(canSend(state)).toBe(true);
  });

  it.each(["uploaded", "unavailable"] as const)(
    "送信時にリンクが %s になっていた時、そのリンクでは続けられない状態になること",
    (reason) => {
      // Act
      const state = after(...recorded, { type: "send_started" }, { type: "link_gone", reason });

      // Assert
      expect(state).toEqual({ step: "gone", reason });
    },
  );
});

describe("順序の合わない出来事", () => {
  it.each([
    ["確認中に届いた録画開始", recorded, { type: "recording_started" }],
    ["確認中に届いた送信完了", recorded, { type: "sent" }],
    ["録画前に届いた動画", [{ type: "camera_opened" }], { type: "clip_ready", clip }],
    [
      "完了後に届いたリンク失効",
      [...recorded, { type: "send_started" }, { type: "sent" }],
      { type: "link_gone", reason: "uploaded" },
    ],
  ] as const)("%s の時、画面が変わらないこと", (_, events, late) => {
    // Arrange
    const state = after(...events);

    // Act
    const next = reduce(state, late);

    // Assert
    expect(next).toBe(state);
  });
});
