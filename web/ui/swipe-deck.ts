import { createParts } from "@ui-sdk/react/primitive";
import { bindDrag, definePrimitive, dispatch, dragThreshold } from "@ui-sdk/core";
import type { ChangeDetails } from "@ui-sdk/core";
import { createVelocityTracker } from "@ui-sdk/core/gesture";
import {
  createValue,
  decisionAt,
  exitFor,
  gripAt,
  offsetKeepingGripInPlace,
  springs,
  thresholdFor,
  tiltAt,
} from "./motion.ts";
import type { Decision } from "./motion.ts";
import { buzz } from "./buzz.ts";
import { prefersReducedMotion } from "./reduced-motion.ts";

type DeckEntry = { key: string; decision: Decision | null };

type SwipeDeckOptions = {
  entries: ReadonlyArray<DeckEntry>;
  index: number;
  onDecide?: (choice: { key: string; decision: Decision }, details: ChangeDetails<string>) => void;
  onUndo?: (key: string, details: ChangeDetails<string>) => void;
  onOpenCard?: (key: string, details: ChangeDetails<string>) => void;
  onHoldingChange?: (holding: boolean) => void;
  hint: () => boolean;
};

const cardPeek = 13;
const cardShrink = 0.055;
const liftWidth = 0.8;
const disarmBelow = 0.85;
const clickAfterDragMs = 80;
const hintLean = 56;
const hintStepMs = 520;
const hintDelayMs = 700;
const fillFade = { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };
const visibleDepth = 2;

const isElement = (target: EventTarget | null): target is Element =>
  target !== null && "closest" in target;

function isWithinReach(el: HTMLElement) {
  const { x, y, width, height } = el.getBoundingClientRect();
  return el.contains(el.ownerDocument.elementFromPoint(x + width / 2, y + height / 2));
}

type Body = ReturnType<typeof createBody>;
function createBody(el: HTMLElement, depth: number) {
  return {
    el,
    x: createValue(0, 0.3),
    y: createValue(0, 0.3),
    depth: createValue(depth, 0.002),
    grip: createValue(1, 0.01),
    gx: createValue(0, 0.3),
    gy: createValue(0, 0.3),
    fade: createValue(1, 0.01),
    veil: el.querySelector<HTMLElement>("[data-veil]"),
    stamps: {
      like: el.querySelector<HTMLElement>("[data-stamp=like]"),
      pass: el.querySelector<HTMLElement>("[data-stamp=pass]"),
    },
    decision: null as Decision | null,
  };
}

const swipeDeck = definePrimitive({
  name: "swipe-deck",
  options: {
    entries: "value",
    index: "number",
    onDecide: "callback",
    onUndo: "callback",
    onOpenCard: "callback",
    onHoldingChange: "callback",
    hint: "action",
  },
  state: ({ entries, index }: SwipeDeckOptions) => ({ entries, index }),
  sync: ({ entries, index }: SwipeDeckOptions) => ({ entries, index }),
  api: (context) => {
    const bodies = new Map<string, Body>();
    const speedX = createVelocityTracker();
    const speedY = createVelocityTracker();
    let frame = 0;
    let stopDrag: (() => void) | undefined;
    let holding = false;
    let fillFollowsFinger = false;
    let thrownLiftSpeed = 0;
    let focusMessageNext = false;
    let focusPassNext = false;
    let hinting: Body | null = null;
    let hintFrame = 0;
    let hintTimer: ReturnType<typeof setTimeout> | undefined;
    let armed: Decision | null = null;
    let skipAnimation = false;
    let press = { canOpen: true };

    let last = { index: context.options().index, lift: 0 };

    const entries = () => context.options().entries;
    const top = () => entries()[context.options().index];
    const topBody = () => {
      const entry = top();
      return entry && bodies.get(entry.key);
    };
    let size = { width: 1, height: 1, viewport: 1 };

    const lift = () => {
      const body = topBody();
      if (!body || prefersReducedMotion()) {
        return 0;
      }
      return Math.min(1, Math.abs(body.x.get()) / (size.width * liftWidth));
    };

    const armedAt = (x: number) =>
      armed && x > 0 === (armed === "like") && Math.abs(x) > thresholdFor(size.width) * disarmBelow
        ? armed
        : decisionAt(x, { vx: 0, vy: 0 }, size.width);

    function arm(next: Decision | null) {
      if (armed === next) {
        return;
      }
      armed = next;
      const root = context.element("root");
      if (next) {
        root?.setAttribute("data-armed", next);
      } else {
        root?.removeAttribute("data-armed");
      }
    }

    const fillOf = (side: Decision) =>
      context.element(side)?.querySelector<HTMLElement>("[data-fill]") ?? null;

    function stopHint() {
      const stopped = hinting;
      hinting = null;
      cancelAnimationFrame(hintFrame);
      clearTimeout(hintTimer);
      return stopped;
    }

    function render() {
      const { index } = context.options();
      const rise = lift();
      if (index === last.index) {
        last.lift = rise;
      }
      const current = topBody();
      entries().forEach(({ key }, position) => {
        const body = bodies.get(key);
        if (!body) {
          return;
        }
        const { width, height } = size;
        const x = body.x.get();
        const depth = Math.max(0, body.depth.get() - (position > index ? rise : 0));
        const gone = position < index && !body.x.moving() && !body.fade.moving();
        const tilt = tiltAt(x, width, body.grip.get());
        const kept = offsetKeepingGripInPlace(body.gx.get(), body.gy.get(), tilt);
        const sunk = depth * (cardPeek + (height * cardShrink) / 2);
        body.el.style.transform = `translate3d(${x + kept.x}px, ${body.y.get() + kept.y + sunk}px, 0) rotate(${tilt}deg) scale(${1 - depth * cardShrink})`;
        body.el.style.opacity = String(
          Math.min(body.fade.get(), Math.max(0, visibleDepth + 1 - depth)),
        );
        if (body.veil) {
          body.veil.style.opacity = String(Math.min(0.6, depth * 0.3));
        }
        body.el.style.visibility = gone ? "hidden" : "visible";
        const progress = Math.min(1, Math.max(0, (Math.abs(x) - 12) / (thresholdFor(width) - 12)));
        for (const side of ["like", "pass"] as const) {
          const stamp = body.stamps[side];
          if (stamp) {
            stamp.style.opacity = String(x > 0 === (side === "like") ? progress : 0);
          }
        }
        if (body === current) {
          for (const side of ["like", "pass"] as const) {
            const fill = fillOf(side);
            if (fill) {
              const share = fillFollowsFinger && x > 0 === (side === "like") ? progress : 0;
              fill.style.opacity = String(share);
            }
          }
        }
      });
    }

    function tick(now: number) {
      if (focusMessageNext) {
        focusMessageNext = false;
        context
          .element("root")
          ?.querySelector<HTMLElement>("[data-message] h1")
          ?.focus({ preventScroll: true });
      }
      if (focusPassNext) {
        focusPassNext = false;
        context.element("pass")?.focus({ preventScroll: true });
      }
      let moving = false;
      for (const body of bodies.values()) {
        for (const value of [body.x, body.y, body.depth, body.grip, body.gx, body.gy, body.fade]) {
          moving = value.tick(now) || moving;
        }
      }
      render();
      frame = moving ? requestAnimationFrame(tick) : 0;
    }
    function run() {
      frame ||= requestAnimationFrame(tick);
    }

    function sendAway(body: Body, decision: Decision, vx: number, vy: number, thrown: boolean) {
      stopHint();
      const now = performance.now();
      const exit = exitFor(decision, size, { y: body.y.get(), vx, vy });
      body.decision = decision;
      if (skipAnimation) {
        body.x.set(exit.x);
        body.y.set(0);
        return;
      }
      if (prefersReducedMotion()) {
        body.fade.to(0, { response: 0.22, damping: 1 }, now, 0);
        return;
      }
      const spring = thrown ? springs.leave : springs.press;
      body.x.to(exit.x, spring, now, vx);
      body.y.to(exit.y, spring, now, vy);
    }

    function decide(
      decision: Decision,
      reason: string,
      event: Event | undefined,
      throwing: { vx: number; vy: number } | null = null,
    ) {
      const entry = top();
      const body = topBody();
      if (!entry || !body) {
        return false;
      }
      const side = decision === "like" ? 1 : -1;
      const vx = throwing?.vx ?? side * 0.9;
      const last = !entries()[context.options().index + 1];
      focusMessageNext =
        last && context.element("root")?.contains(body.el.ownerDocument.activeElement) === true;
      thrownLiftSpeed = lift() < 1 ? Math.max(0, vx * side) / (size.width * liftWidth) : 0;
      dispatch(context, "onDecide", { key: entry.key, decision }, { reason, event });
      if (!skipAnimation) {
        fillOf(decision)?.animate([{ opacity: 1 }, { opacity: 0 }], fillFade);
      }
      fillFollowsFinger = false;
      sendAway(body, decision, vx, throwing?.vy ?? -0.12, throwing !== null);
      arm(null);
      run();
      return true;
    }

    function arrange() {
      const { index } = context.options();
      const now = performance.now();
      const changed = index !== last.index;
      const before = last;
      entries().forEach(({ key, decision }, position) => {
        const body = bodies.get(key);
        if (!body) {
          return;
        }
        if (decision && body.decision !== decision) {
          sendAway(body, decision, 0, 0, false);
        } else if (!decision && body.decision) {
          body.decision = null;
          bringBack(body, now);
        }
        const rest = Math.max(0, position - index);
        if (body.depth.target() === rest && !changed) {
          return;
        }
        const shown = body.depth.get() - (position > before.index ? before.lift : 0);
        if (skipAnimation || prefersReducedMotion()) {
          body.depth.set(rest);
        } else {
          body.depth.jumpKeepingSpeed(shown + (position > index ? lift() : 0));
          const speed = body.depth.speed() - (position > before.index ? thrownLiftSpeed : 0);
          body.depth.to(rest, springs.stack, now, Math.max(-0.008, Math.min(0.008, speed)));
        }
      });
      if (changed) {
        thrownLiftSpeed = 0;
      }
      last = { index, lift: lift() };
      if (skipAnimation && changed) {
        render();
        skipAnimation = false;
      }
      run();
    }

    function bringBack(body: Body, now: number) {
      fillFollowsFinger = false;
      if (skipAnimation || prefersReducedMotion()) {
        body.x.set(0);
        body.y.set(0);
        if (skipAnimation) {
          body.fade.set(1);
        } else {
          body.fade.to(1, { response: 0.22, damping: 1 }, now);
        }
        return;
      }
      body.fade.to(1, { response: 0.22, damping: 1 }, now);
      body.x.to(0, springs.comeBack, now);
      body.y.to(0, springs.comeBack, now);
    }

    context.onOptions(arrange);
    context.onDestroy(() => {
      cancelAnimationFrame(frame);
      stopHint();
      stopDrag?.();
      setHolding(false);
    });

    function setHolding(next: boolean) {
      if (holding !== next) {
        holding = next;
        context.options().onHoldingChange?.(next);
      }
    }

    function undo(event?: Event) {
      const previous = entries()[context.options().index - 1];
      if (previous && !holding) {
        const hinted = stopHint();
        if (hinted) {
          bringBack(hinted, performance.now());
          run();
        }
        const button = context.element("undo");
        if (context.options().index === 1 && button === button?.ownerDocument.activeElement) {
          focusPassNext = true;
        }
        dispatch(context, "onUndo", previous.key, { reason: "press", event });
      }
    }

    function leanInTurn(body: Body, [x, ...rest]: ReadonlyArray<number>) {
      if (x === undefined) {
        hinting = null;
        return;
      }
      body.x.to(x, springs.hint, performance.now());
      run();
      const onceDrawn = () => leanInTurn(body, rest);
      hintTimer = setTimeout(() => {
        hintFrame = requestAnimationFrame(onceDrawn);
      }, hintStepMs);
    }

    function playHint(body: Body) {
      if (
        isWithinReach(body.el) &&
        !holding &&
        !prefersReducedMotion() &&
        !body.x.moving() &&
        context.options().hint()
      ) {
        fillFollowsFinger = true;
        hinting = body;
        leanInTurn(body, [hintLean, -hintLean, 0]);
      }
    }

    return {
      undo,
      measure(root: HTMLElement) {
        const observer = new ResizeObserver(() => {
          const card = topBody()?.el ?? bodies.values().next().value?.el;
          size = {
            width: card?.offsetWidth || root.offsetWidth || 1,
            height: card?.offsetHeight || root.offsetHeight || 1,
            viewport: root.ownerDocument.documentElement.clientWidth,
          };
          run();
        });
        observer.observe(root);
        observer.observe(root.ownerDocument.documentElement);
        return () => observer.disconnect();
      },
      bindCard(el: HTMLElement, key: string) {
        const position = entries().findIndex((entry) => entry.key === key);
        const { index } = context.options();
        const body = createBody(el, Math.max(0, position - index));
        const decision = entries()[position]?.decision ?? null;
        if (decision) {
          body.decision = decision;
          body.x.set(exitFor(decision, size, { y: 0, vx: 0, vy: 0 }).x);
        }
        bodies.set(key, body);
        render();
        const hinting = setTimeout(() => requestAnimationFrame(() => playHint(body)), hintDelayMs);
        return () => {
          clearTimeout(hinting);
          bodies.delete(key);
        };
      },
      pointerdown(event: PointerEvent, el: HTMLElement, key: string) {
        const body = bodies.get(key);
        if (!body || holding || !event.isPrimary || event.button !== 0 || top()?.key !== key) {
          return;
        }
        stopDrag?.();
        skipAnimation = false;
        const from = { x: body.x.get(), y: body.y.get() };
        const caughtHint = stopHint() !== null;
        setHolding(true);
        const caughtInFlight = !caughtHint && body.x.moving() && Math.hypot(from.x, from.y) > 4;
        body.x.set(from.x);
        body.y.set(from.y);
        const current = { canOpen: !caughtInFlight };
        press = current;
        const rect = el.getBoundingClientRect();
        const grip = {
          grip: gripAt((event.clientY - rect.top) / rect.height),
          gx: event.clientX - (rect.left + rect.right) / 2,
          gy: event.clientY - (rect.top + rect.bottom) / 2,
        };
        let moved = false;
        speedX.reset();
        speedY.reset();
        speedX.add(event.timeStamp, event.clientX);
        speedY.add(event.timeStamp, event.clientY);
        stopDrag = bindDrag(el, event, {
          threshold: dragThreshold,
          cancelOnEscape: true,
          onStart: () => {
            for (const part of ["grip", "gx", "gy"] as const) {
              if (Math.abs(from.x) < 1) {
                body[part].set(grip[part]);
              } else {
                body[part].to(grip[part], springs.stack, performance.now(), 0);
              }
            }
            run();
            current.canOpen = false;
            moved = fillFollowsFinger = true;
          },
          onMove: ({ x, y, event: move }) => {
            for (const point of [...(move.getCoalescedEvents?.() ?? []), move]) {
              speedX.add(point.timeStamp, point.clientX);
              speedY.add(point.timeStamp, point.clientY);
            }
            body.x.set(from.x + x - event.clientX);
            body.y.set(from.y + y - event.clientY);
            const next = armedAt(body.x.get());
            if (next && next !== armed) {
              buzz(8);
            }
            arm(next);
            render();
          },
          onEnd: (end, canceled) => {
            stopDrag = undefined;
            setTimeout(() => {
              current.canOpen = true;
            }, clickAfterDragMs);
            setHolding(false);
            const vx = canceled ? 0 : speedX.velocity(end.timeStamp);
            const vy = canceled ? 0 : speedY.velocity(end.timeStamp);
            const decision =
              canceled || !moved ? null : decisionAt(body.x.get(), { vx, vy }, size.width, armed);
            const felt = armed;
            if (decision && decide(decision, "swipe", end, { vx, vy })) {
              const flickedBeforeThreshold = decision !== felt;
              if (flickedBeforeThreshold) {
                buzz(8);
              }
              return;
            }
            arm(null);
            const now = performance.now();
            const spring = prefersReducedMotion() ? { response: 0.2, damping: 1 } : springs.settle;
            body.x.to(0, spring, now, vx);
            body.y.to(0, spring, now, vy);
            run();
          },
        });
      },
      open(key: string, event?: Event) {
        if (press.canOpen && top()?.key === key) {
          dispatch(context, "onOpenCard", key, { reason: "press", event });
        }
      },
      openTop(event?: Event) {
        const entry = top();
        if (entry && !holding) {
          dispatch(context, "onOpenCard", entry.key, { reason: "press", event });
        }
      },
      choose(decision: Decision, event?: Event) {
        if (!holding) {
          decide(decision, "press", event);
        }
      },
      keydown(event: KeyboardEvent) {
        const target = event.target;
        if (
          holding ||
          context.element("root")?.hasAttribute("inert") ||
          event.defaultPrevented ||
          event.altKey ||
          event.shiftKey ||
          (isElement(target) &&
            target.closest(
              "input,textarea,select,[role=combobox][aria-expanded=true],[role=listbox],[role=dialog]",
            ))
        ) {
          return;
        }
        const withModifier = event.metaKey || event.ctrlKey;
        const undoes = withModifier ? event.key === "z" : event.key === "Backspace";
        const decision =
          event.key === "ArrowRight" ? "like" : event.key === "ArrowLeft" ? "pass" : null;
        const heldTooLong = event.repeat && (undoes || decision);
        if (heldTooLong) {
          event.preventDefault();
        } else if (undoes) {
          event.preventDefault();
          skipAnimation = context.options().index > 0;
          undo(event);
        } else if (decision && !withModifier) {
          event.preventDefault();
          skipAnimation = Boolean(top());
          decide(decision, "keyboard", event);
        } else if (event.key === "ArrowUp" && !withModifier) {
          const entry = top();
          if (entry) {
            event.preventDefault();
            dispatch(context, "onOpenCard", entry.key, { reason: "keyboard", event });
          }
        }
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      bind: (el, { api }) => {
        const doc = el.ownerDocument;
        const stopMeasuring = api.measure(el);
        const onKey = (event: KeyboardEvent) => api.keydown(event);
        doc.addEventListener("keydown", onKey);
        return () => {
          stopMeasuring();
          doc.removeEventListener("keydown", onKey);
        };
      },
    }),
    card: slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, { key }) => {
        const position = state.entries.findIndex((entry) => entry.key === key);
        const place =
          position === state.index ? "top" : position < state.index ? "decided" : "below";
        return { "data-place": place, inert: place === "top" ? undefined : "" };
      },
      on: {
        pointerdown: (event, { api, el, key }) => {
          if (el) {
            api.pointerdown(event, el, key);
          }
        },
        click: (event, { api, key }) => api.open(key, event),
      },
      bind: (el, { api, key }) => api.bindCard(el, key),
    }),
    pass: slot({
      attrs: (state) => ({ type: "button", disabled: disabled(!state.entries[state.index]) }),
      press: ({ api }, event) => api.choose("pass", event),
    }),
    like: slot({
      attrs: (state) => ({ type: "button", disabled: disabled(!state.entries[state.index]) }),
      press: ({ api }, event) => api.choose("like", event),
    }),
    detail: slot({
      attrs: (state) => ({ type: "button", disabled: disabled(!state.entries[state.index]) }),
      press: ({ api }, event) => api.openTop(event),
    }),
    undo: slot({
      attrs: (state) => ({ type: "button", disabled: disabled(state.index === 0) }),
      press: ({ api }, event) => api.undo(event),
    }),
  }),
});

const disabled = (value: boolean) => (value ? "" : undefined);

export const DeckParts = createParts(swipeDeck, {
  root: "div",
  card: "article",
  pass: "button",
  like: "button",
  undo: "button",
  detail: "button",
});
