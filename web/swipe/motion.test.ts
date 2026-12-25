import { describe, expect, it } from "vite-plus/test";
import { createValue, decisionAt, exitFor, gripAt, holdAt, springs, tiltAt } from "./motion.ts";

const width = 360;

describe("離した時の判定", () => {
  it.each([
    ["しきい値を越えて止めた", 120, 0, 0, "like"],
    ["左のしきい値を越えて止めた", -120, 0, 0, "pass"],
    ["しきい値の手前で止めた", 90, 0, 0, null],
    ["短く素早くはじいた", 30, 0.8, 0.1, "like"],
    ["左へ短く素早くはじいた", -30, -0.8, 0.1, "pass"],
    ["しきい値を越えてから中央へ投げ返した", 130, -1, 0, null],
    ["遠くまで動かしてから、着地点が届かない弱さで投げ返した", 200, -0.4, 0, null],
    ["ほぼ真上へはじいた", 5, 0.7, -2.5, null],
  ])("%s時、位置%dpx・横の速度%dpx/ms・縦の速度%dpx/msは%sになること", (_, x, vx, vy, expected) => {
    // Act
    const decision = decisionAt(x, { vx, vy }, width);

    // Assert
    expect(decision).toBe(expected);
  });
});

describe("カードの傾き", () => {
  it("下側を持って動かした時、上側を持った時と逆に傾くこと", () => {
    // Act
    const [top, bottom] = [gripAt(0.1), gripAt(0.9)].map((grip) => tiltAt(100, width, grip));

    // Assert
    expect(top).toBeGreaterThan(0);
    expect(bottom).toBeCloseTo(-(top ?? 0));
  });
});

describe("つかんだ点", () => {
  it("カードの上の方を持って傾いた時、指の下の点が動かないこと", () => {
    // Arrange
    const [gx, gy, degrees] = [40, -200, 12];
    const turn = (degrees * Math.PI) / 180;

    // Act
    const moved = holdAt(gx, gy, degrees);

    // Assert
    expect(gx * Math.cos(turn) - gy * Math.sin(turn) + moved.x).toBeCloseTo(gx);
    expect(gx * Math.sin(turn) + gy * Math.cos(turn) + moved.y).toBeCloseTo(gy);
  });
});

describe("飛んでいく先", () => {
  it("斜め上へ投げた時、投げた向きのまま画面の外まで進むこと", () => {
    // Arrange
    const size = { width, height: 560, viewport: 390 };

    // Act
    const exit = exitFor("like", size, { y: 10, vx: 1, vy: -0.4 });

    // Assert
    expect(exit.x).toBeGreaterThan(size.viewport / 2 + width / 2);
    expect(exit.y).toBeLessThan(10);
  });
});

describe("ばね", () => {
  it("動いている途中で行き先を変えた時、位置が飛ばず速さを保ったまま向かい、着いたら止まること", () => {
    // Arrange
    const value = createValue(0, 0.3);
    value.to(100, springs.stack, 0);
    value.tick(84);
    const before = value.get();
    value.tick(100);
    const at = value.get();

    // Act
    value.to(-50, springs.stack, 100);
    value.tick(101);
    const after = value.get();
    const moving = value.tick(5000);

    // Assert
    expect(after - at).toBeCloseTo((at - before) / 16, 0);
    expect(after).toBeGreaterThan(at);
    expect(moving).toBe(false);
    expect(value.get()).toBe(-50);
  });
});
