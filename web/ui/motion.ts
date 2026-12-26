import { projectDistance, solveSpring } from "@ui-sdk/core/gesture";

export { createVelocityTracker } from "@ui-sdk/core/gesture";

export type Decision = "like" | "pass";

export const springs = {
  settle: { response: 0.34, damping: 0.72 },
  leave: { response: 0.42, damping: 1 },
  press: { response: 0.5, damping: 1 },
  comeBack: { response: 0.42, damping: 0.82 },
  stack: { response: 0.36, damping: 0.86 },
  hint: { response: 0.5, damping: 1 },
} as const;
type Spring = { response: number; damping: number };

const speedKeptPerMs = 0.994;

export const thresholdFor = (width: number) => Math.min(120, width * 0.3);

const tremblingSpeed = 0.2;

export function decisionAt(
  x: number,
  { vx, vy }: { vx: number; vy: number },
  width: number,
  shown: Decision | null = null,
): Decision | null {
  const landing = x + projectDistance(vx, speedKeptPerMs);
  const thrownBack = vx * x < 0 && Math.abs(vx) > tremblingSpeed;
  const reached = Math.abs(x) >= thresholdFor(width);
  if (thrownBack) {
    return null;
  }
  if (shown) {
    return shown;
  }
  if (
    Math.sign(landing) !== Math.sign(x) ||
    Math.abs(landing) < thresholdFor(width) ||
    (!reached && Math.abs(vy) > Math.abs(vx))
  ) {
    return null;
  }
  return landing > 0 ? "like" : "pass";
}

export function gripAt(fraction: number) {
  const fromMiddle = 1 - 2 * Math.min(1, Math.max(0, fraction));
  return (fromMiddle >= 0 ? 1 : -1) * (0.45 + 0.55 * Math.abs(fromMiddle));
}
const maxTilt = 15;
export const tiltAt = (x: number, width: number, grip: number) =>
  Math.max(-1.6, Math.min(1.6, x / width)) * maxTilt * grip;

export function offsetKeepingGripInPlace(gx: number, gy: number, degrees: number) {
  const turn = (degrees * Math.PI) / 180;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  return { x: gy * sin + gx * (1 - cos), y: gy * (1 - cos) - gx * sin };
}

export function exitFor(
  decision: Decision,
  { width, height, viewport }: { width: number; height: number; viewport: number },
  { y, vx, vy }: { y: number; vx: number; vy: number },
) {
  const side = decision === "like" ? 1 : -1;
  const x = side * (viewport / 2 + Math.hypot(width, height) / 2 + height / 5);
  const slope = Math.abs(vx) > 0.05 ? vy / Math.abs(vx) : 0;
  return { x, y: y + Math.max(-0.6, Math.min(0.6, slope)) * Math.abs(x) };
}

export function createValue(initial: number, precision: number) {
  let value = initial;
  let speed = 0;
  let target = initial;
  let started = 0;
  let solver: ReturnType<typeof solveSpring> | null = null;
  return {
    get: () => value,
    speed: () => speed,
    target: () => target,
    moving: () => solver !== null,
    set(next: number) {
      value = target = next;
      speed = 0;
      solver = null;
    },
    jumpKeepingSpeed(next: number) {
      value = next;
    },
    to(next: number, spring: Spring, now: number, velocity = speed) {
      target = next;
      started = now;
      speed = velocity;
      solver = solveSpring(spring.response, spring.damping, value - next, velocity);
    },
    tick(now: number) {
      if (!solver) {
        return false;
      }
      const elapsed = Math.max(0, now - started);
      value = target + solver.position(elapsed);
      speed = solver.velocity(elapsed);
      if (Math.abs(value - target) < precision && Math.abs(speed) < precision / 25) {
        value = target;
        speed = 0;
        solver = null;
      }
      return solver !== null;
    },
  };
}
