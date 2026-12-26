import { buzz } from "../../ui/buzz.ts";
import { createValue, createVelocityTracker, springs } from "../../ui/motion.ts";
import { prefersReducedMotion } from "../../ui/reduced-motion.ts";

const commitShare = 0.9;
const dragThreshold = 6;
const nudge = 18;
const uncommitShare = 0.84;
const pullBackSpeed = -0.2;
const maxSpeed = 3;
const land = { response: 0.22, damping: 1 };

const speedWithoutOvershoot = ({ response }: { response: number }, distance: number) =>
  ((2 * Math.PI) / (response * 1000)) * distance;
const yielding = (over: number) => Math.sign(over) * 3 * (1 - Math.exp(-Math.abs(over) / 40));

type Parts = { slide: HTMLElement; knob: HTMLElement; fill: HTMLElement; label: HTMLElement };
export function partsOf(slide: HTMLElement): Parts | null {
  const [knob, fill, label] = ["[data-knob]", "[data-fill]", "[data-label]"].map((part) =>
    slide.querySelector<HTMLElement>(part),
  );
  return knob && fill && label ? { slide, knob, fill, label } : null;
}

export function createSlide({ slide, knob, fill, label }: Parts, onArrive: () => void) {
  const x = createValue(0, 0.3);
  const speed = createVelocityTracker();
  const stopping = new AbortController();
  const listening = { signal: stopping.signal };
  let travel = 1;
  let frame = 0;
  let drag: { id: number; from: number; grabbed: number; far: boolean } | null = null;
  let armed = false;
  let sent = false;
  let dragged = false;
  let hinting = false;
  let hint: ReturnType<typeof setTimeout> | undefined;

  function arm(next: boolean) {
    if (armed === next) {
      return;
    }
    armed = next;
    slide.toggleAttribute("data-armed", next);
    if (next) {
      buzz(12);
    }
  }
  function render() {
    const at = x.get();
    const progress = Math.min(1, Math.max(0, at / travel));
    knob.style.translate = `${at}px`;
    fill.style.clipPath = `inset(0 ${Math.max(0, travel - at)}px 0 0 round 24px)`;
    fill.style.opacity = String(Math.min(1, progress * 6));
    label.style.opacity = String(armed || sent ? 1 : Math.max(0, 1 - progress * 1.8));
  }
  function tick(now: number) {
    const moving = x.tick(now);
    render();
    frame = moving ? requestAnimationFrame(tick) : 0;
  }
  function go(to: number, spring: { response: number; damping: number }, velocity = 0) {
    if (prefersReducedMotion()) {
      if (Math.abs(x.get() - to) > 1) {
        knob.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease" });
      }
      x.set(to);
      render();
      return;
    }
    x.to(to, spring, performance.now(), velocity);
    frame ||= requestAnimationFrame(tick);
  }

  const measuring = new ResizeObserver(() => {
    const share = x.get() / travel;
    travel = Math.max(1, slide.clientWidth - knob.offsetWidth - 2 * knob.offsetLeft);
    if (share !== 0 && !drag) {
      x.set((sent ? 1 : share) * travel);
      render();
      if (!sent) {
        go(0, springs.settle);
      }
    }
  });
  measuring.observe(slide);

  slide.addEventListener(
    "pointerdown",
    (event) => {
      dragged = false;
      if (sent || drag || "sent" in slide.dataset || event.button !== 0) {
        return;
      }
      clearTimeout(hint);
      dragged = x.moving() && !hinting;
      hinting = false;
      x.set(x.get());
      slide.setPointerCapture(event.pointerId);
      slide.toggleAttribute("data-held", true);
      speed.reset();
      speed.add(event.timeStamp, event.clientX);
      drag = { id: event.pointerId, from: event.clientX, grabbed: x.get(), far: false };
    },
    listening,
  );
  slide.addEventListener(
    "pointermove",
    (event) => {
      if (drag?.id !== event.pointerId) {
        return;
      }
      speed.add(event.timeStamp, event.clientX);
      const by = event.clientX - drag.from;
      if (!drag.far) {
        if (Math.abs(by) < dragThreshold) {
          return;
        }
        drag.far = true;
        dragged = true;
        drag.from += Math.sign(by) * dragThreshold;
        slide.toggleAttribute("data-dragging", true);
      }
      const to = drag.grabbed + event.clientX - drag.from;
      const within = Math.min(travel, Math.max(0, to));
      x.set(within + yielding(to - within));
      arm(x.get() / travel >= (armed ? uncommitShare : commitShare));
      render();
    },
    listening,
  );
  const release = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) {
      return;
    }
    drag = null;
    slide.removeAttribute("data-dragging");
    slide.removeAttribute("data-held");
    const { left, right, top, bottom } = slide.getBoundingClientRect();
    const { clientX, clientY } = event;
    dragged ||= clientX < left || clientX > right || clientY < top || clientY > bottom;
    setTimeout(() => {
      dragged = false;
    }, 0);
    const vx = Math.max(-maxSpeed, Math.min(maxSpeed, speed.velocity(event.timeStamp)));
    if (armed && event.type === "pointerup" && vx > pullBackSpeed) {
      sent = true;
      go(travel, land, Math.max(0, Math.min(vx, speedWithoutOvershoot(land, travel - x.get()))));
      onArrive();
    } else if (x.get() !== 0) {
      arm(false);
      go(0, springs.settle, Math.max(vx, -speedWithoutOvershoot(springs.settle, x.get())));
    }
  };
  slide.addEventListener("pointerup", release, listening);
  slide.addEventListener("pointercancel", release, listening);
  slide.addEventListener("lostpointercapture", release, listening);
  slide.addEventListener(
    "click",
    (event) => {
      if (dragged || sent) {
        event.preventDefault();
        event.stopPropagation();
      }
      dragged = false;
    },
    { capture: true, ...listening },
  );

  return {
    destroy() {
      stopping.abort();
      measuring.disconnect();
      clearTimeout(hint);
      cancelAnimationFrame(frame);
    },
    reset() {
      sent = false;
      arm(false);
      if (x.get() !== 0) {
        go(0, springs.settle);
      }
      render();
    },
    held: () => drag !== null,
    hint() {
      if (prefersReducedMotion()) {
        return;
      }
      hint = setTimeout(() => {
        hinting = true;
        go(nudge, springs.hint);
        hint = setTimeout(() => go(0, springs.settle), 260);
      }, 900);
    },
  };
}
