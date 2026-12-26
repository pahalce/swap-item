import { projectDistance, solveSpring } from "@ui-sdk/core/gesture";

export type Decision = "like" | "pass";

// A spring is a response (seconds) and a damping ratio (1 never overshoots).
// Only motion that a finger started may overshoot.
export const springs = {
  // Let go before the threshold: back under the finger's spot, fast, with a little life.
  settle: { response: 0.34, damping: 0.72 },
  // Thrown: keeps the finger's speed, then leaves the screen.
  leave: { response: 0.42, damping: 1 },
  // Pressed instead of thrown: no force was applied, so no overshoot.
  press: { response: 0.5, damping: 1 },
  // Undo brings the card back the way it left.
  comeBack: { response: 0.42, damping: 0.82 },
  // The cards below step forward.
  stack: { response: 0.36, damping: 0.86 },
  // The first-visit nudge leans to each side in turn.
  hint: { response: 0.5, damping: 1 },
} as const;
type Spring = { response: number; damping: number };

// How much speed is left after each millisecond when guessing where a throw lands.
const glide = 0.994;

export const thresholdFor = (width: number) => Math.min(120, width * 0.3);

// Slower than this, a finger moving back is only trembling.
const returning = 0.2;

// What letting go now would do. A flick counts by where it would land, so a short
// fast one is enough. Throwing back toward the middle means "never mind", and a flick
// that goes more up or down than sideways chooses nothing.
export function decisionAt(
  x: number,
  { vx, vy }: { vx: number; vy: number },
  width: number,
  // The choice the card is showing. Letting go keeps that promise.
  shown: Decision | null = null,
): Decision | null {
  const landing = x + projectDistance(vx, glide);
  const thrownBack = vx * x < 0 && Math.abs(vx) > returning;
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

// A card turns around the point opposite the finger: held by its top it leans into the
// drag, held by its bottom it leans the other way.
export function gripAt(fraction: number) {
  const fromMiddle = 1 - 2 * Math.min(1, Math.max(0, fraction));
  return (fromMiddle >= 0 ? 1 : -1) * (0.45 + 0.55 * Math.abs(fromMiddle));
}
const maxTilt = 15;
export const tiltAt = (x: number, width: number, grip: number) =>
  Math.max(-1.6, Math.min(1.6, x / width)) * maxTilt * grip;

// The browser turns a card around its middle. This is how far to move it so that the
// point under the finger, `gx`,`gy` from the middle, stays under the finger.
export function holdAt(gx: number, gy: number, degrees: number) {
  const turn = (degrees * Math.PI) / 180;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  return { x: gy * sin + gx * (1 - cos), y: gy * (1 - cos) - gx * sin };
}

// Far enough that a turned card is fully outside, continuing along the throw.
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

// One animated number. It always starts from where it is, at the speed it has, so any
// motion can be caught or redirected halfway.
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
    // Continues from another number at the same speed.
    rebase(next: number) {
      value = next;
    },
    to(next: number, spring: Spring, now: number, velocity = speed) {
      target = next;
      started = now;
      speed = velocity;
      solver = solveSpring(spring.response, spring.damping, value - next, velocity);
    },
    // Advances to `now` and says whether it is still moving.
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
