import { bindDrag, definePrimitive, dispatch, dragThreshold } from "@ui-sdk/core";
import type { ChangeDetails } from "@ui-sdk/core";
import { createVelocityTracker } from "@ui-sdk/core/gesture";
import {
  createValue,
  decisionAt,
  exitFor,
  gripAt,
  holdAt,
  springs,
  thresholdFor,
  tiltAt,
} from "./motion.ts";
import type { Decision } from "./motion.ts";

type DeckEntry = { key: string; decision: Decision | null };

type SwipeDeckOptions = {
  // Every card in order. Cards before `index` are decided, the one at `index` is on top.
  entries: ReadonlyArray<DeckEntry>;
  index: number;
  onDecide?: (choice: { key: string; decision: Decision }, details: ChangeDetails<string>) => void;
  onUndo?: (key: string, details: ChangeDetails<string>) => void;
  onOpenCard?: (key: string, details: ChangeDetails<string>) => void;
  onHoldingChange?: (holding: boolean) => void;
  // Lean the first card once to each side, for people who have never swiped here.
  hint?: boolean;
};

// How far the edge of each lower card shows, and how much smaller it is.
const cardPeek = 13;
const cardShrink = 0.055;
// Moving this many card widths lifts the cards below by one step.
const liftWidth = 0.8;
const keptArmed = 0.85;
// iOS can deliver the click of a touch a little after its end.
const clickDelay = 80;
const hintLean = 56;
const fillFade = { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };
const visibleDepth = 2;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const buzz = (pattern: number | Array<number>) => {
  // iOS has no Vibration API; the visual snap carries the message alone there.
  if ("vibrate" in navigator) {
    navigator.vibrate(pattern);
  }
};

const isElement = (target: EventTarget | null): target is Element =>
  target !== null && "closest" in target;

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

/**
 * A stack of cards to throw left or right. React owns which card is on top; this owns
 * where every card is. Each card always springs toward the place its state gives it, so
 * a throw, a change of mind and an undo are the same mechanism with another target.
 */
export const swipeDeck = definePrimitive({
  name: "swipe-deck",
  options: {
    entries: "value",
    index: "number",
    onDecide: "callback",
    onUndo: "callback",
    onOpenCard: "callback",
    onHoldingChange: "callback",
    hint: "boolean",
  },
  state: ({ entries, index }: SwipeDeckOptions) => ({ entries, index }),
  sync: ({ entries, index }: SwipeDeckOptions) => ({ entries, index }),
  api: (context) => {
    const bodies = new Map<string, Body>();
    const speedX = createVelocityTracker();
    const speedY = createVelocityTracker();
    let frame = 0;
    let stopDrag: (() => void) | undefined;
    // From the first touch to the release, also while the finger rests.
    let holding = false;
    // The buttons follow the card a finger moves, not one that flies back by itself.
    let filling = false;
    // How fast the last throw was lifting the cards below, for them to go on with.
    let liftSpeed = 0;
    // The focused button is about to be disabled, because the deck ends.
    let refocus = false;
    let startAgain = false;
    let hints: Array<ReturnType<typeof setTimeout>> = [];
    let armed: Decision | null = null;
    // Set while a decision or undo made from the keyboard is applied: it shows at once.
    let instant = false;
    let suppressOpen = false;

    // The arrangement on screen: which card was on top, and how far the rest had risen.
    let last = { index: context.options().index, lift: 0 };

    const entries = () => context.options().entries;
    const top = () => entries()[context.options().index];
    const topBody = () => {
      const entry = top();
      return entry && bodies.get(entry.key);
    };
    // Measured when it changes, not per frame: reading layout between style writes
    // would force a recalculation for every card.
    let size = { width: 1, height: 1, viewport: 1 };

    // The cards below rise as the top one moves away: read from its position, never
    // animated on its own, so both always agree, also halfway through a change of mind.
    const lift = () => {
      const body = topBody();
      if (!body || reducedMotion()) {
        return 0;
      }
      return Math.min(1, Math.abs(body.x.get()) / (size.width * liftWidth));
    };

    // Once armed, a trembling finger near the line does not disarm it.
    const armedAt = (x: number) =>
      armed && x > 0 === (armed === "like") && Math.abs(x) > thresholdFor(size.width) * keptArmed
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
      hints.forEach(clearTimeout);
      hints = [];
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
        const kept = holdAt(body.gx.get(), body.gy.get(), tilt);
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
        // The buttons fill with the drag, which shows that both do the same thing.
        if (body === current) {
          for (const side of ["like", "pass"] as const) {
            const fill = fillOf(side);
            if (fill) {
              const share = filling && x > 0 === (side === "like") ? progress : 0;
              fill.style.opacity = String(share);
            }
          }
        }
      });
    }

    function tick(now: number) {
      if (refocus) {
        refocus = false;
        context
          .element("root")
          ?.querySelector<HTMLElement>("[data-message] h1")
          ?.focus({ preventScroll: true });
      }
      if (startAgain) {
        startAgain = false;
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

    // Sends a decided card away from wherever it is.
    function sendAway(body: Body, decision: Decision, vx: number, vy: number, thrown: boolean) {
      const now = performance.now();
      const exit = exitFor(decision, size, { y: body.y.get(), vx, vy });
      body.decision = decision;
      if (instant) {
        body.x.set(exit.x);
        body.y.set(0);
        return;
      }
      if (reducedMotion()) {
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
      stopHint();
      const last = !entries()[context.options().index + 1];
      refocus =
        last && context.element("root")?.contains(body.el.ownerDocument.activeElement) === true;
      liftSpeed = lift() < 1 ? Math.max(0, vx * side) / (size.width * liftWidth) : 0;
      const canceled = dispatch(
        context,
        "onDecide",
        { key: entry.key, decision },
        { reason, event },
      );
      if (canceled) {
        return false;
      }
      if (!instant) {
        fillOf(decision)?.animate([{ opacity: 1 }, { opacity: 0 }], fillFade);
      }
      filling = false;
      sendAway(body, decision, vx, throwing?.vy ?? -0.12, throwing !== null);
      arm(null);
      run();
      return true;
    }

    // Gives every card the place its position asks for. The rise of the cards below is
    // folded in first, so nothing jumps at the moment the top card changes.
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
        if (instant || reducedMotion()) {
          body.depth.set(rest);
        } else {
          body.depth.rebase(shown + (position > index ? lift() : 0));
          const speed = body.depth.speed() - (position > before.index ? liftSpeed : 0);
          body.depth.to(rest, springs.stack, now, Math.max(-0.008, Math.min(0.008, speed)));
        }
      });
      if (changed) {
        liftSpeed = 0;
      }
      last = { index, lift: lift() };
      if (instant && changed) {
        render();
        instant = false;
      }
      run();
    }

    function bringBack(body: Body, now: number) {
      filling = false;
      if (instant || reducedMotion()) {
        body.x.set(0);
        body.y.set(0);
        if (instant) {
          body.fade.set(1);
        } else {
          body.fade.to(1, { response: 0.22, damping: 1 }, now);
        }
        return;
      }
      // It may have faded away if reduced motion was on at the time.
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
        stopHint();
        const button = context.element("undo");
        if (context.options().index === 1 && button === button?.ownerDocument.activeElement) {
          // The button is about to be disabled, because this is the first card.
          startAgain = true;
        }
        dispatch(context, "onUndo", previous.key, { reason: "press", event });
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
        // The deck stops growing on wide screens, but the way out does not.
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
        return () => {
          bodies.delete(key);
        };
      },
      pointerdown(event: PointerEvent, el: HTMLElement, key: string) {
        const body = bodies.get(key);
        // A second finger never takes over the card.
        if (!body || holding || !event.isPrimary || event.button !== 0 || top()?.key !== key) {
          return;
        }
        stopDrag?.();
        instant = false;
        // Catch it where it is, even on its way back.
        const from = { x: body.x.get(), y: body.y.get() };
        const hinting = hints.length > 0;
        stopHint();
        setHolding(true);
        // Stopping the hint is no catch: a tap still opens the card.
        const caught = !hinting && body.x.moving() && Math.hypot(from.x, from.y) > 4;
        body.x.set(from.x);
        body.y.set(from.y);
        suppressOpen = caught;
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
            // Turn toward the new grip instead of snapping to it.
            for (const part of ["grip", "gx", "gy"] as const) {
              if (Math.abs(from.x) < 1) {
                body[part].set(grip[part]);
              } else {
                body[part].to(grip[part], springs.stack, performance.now(), 0);
              }
            }
            run();
            suppressOpen = moved = filling = true;
          },
          onMove: ({ x, y, event: move }) => {
            // A flick can last three frames: every point the browser merged counts.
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
            // The click that a drag ends with comes right after it; later ones are real.
            setTimeout(() => {
              suppressOpen = false;
            }, clickDelay);
            setHolding(false);
            const vx = canceled ? 0 : speedX.velocity(end.timeStamp);
            const vy = canceled ? 0 : speedY.velocity(end.timeStamp);
            const decision =
              canceled || !moved ? null : decisionAt(body.x.get(), { vx, vy }, size.width, armed);
            const felt = armed;
            if (decision && decide(decision, "swipe", end, { vx, vy })) {
              // A flick is released before it reaches the threshold.
              if (decision !== felt) {
                buzz(8);
              }
              return;
            }
            arm(null);
            const now = performance.now();
            const spring = reducedMotion() ? { response: 0.2, damping: 1 } : springs.settle;
            body.x.to(0, spring, now, vx);
            body.y.to(0, spring, now, vy);
            run();
          },
        });
      },
      open(key: string, event?: Event) {
        if (suppressOpen) {
          suppressOpen = false;
          return;
        }
        if (top()?.key === key) {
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
      // Keys repeat all day, so they show their result at once instead of a flight.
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
        if (event.repeat && (undoes || decision)) {
          // One press, one choice: a key held too long must not go through the deck.
          event.preventDefault();
        } else if (undoes) {
          event.preventDefault();
          instant = context.options().index > 0;
          undo(event);
        } else if (decision && !withModifier) {
          event.preventDefault();
          instant = Boolean(top());
          decide(decision, "keyboard", event);
        } else if (event.key === "ArrowUp" && !withModifier) {
          const entry = top();
          if (entry) {
            event.preventDefault();
            dispatch(context, "onOpenCard", entry.key, { reason: "keyboard", event });
          }
        }
      },
      hint() {
        const body = topBody();
        if (context.options().hint && body && !holding && !reducedMotion() && !body.x.moving()) {
          filling = true;
          hints = [hintLean, -hintLean, 0, 0].map((x, step) =>
            setTimeout(() => {
              body.x.to(x, springs.hint, performance.now());
              run();
              // The last step only waits until the card is still again.
              if (step === 3) {
                hints = [];
              }
            }, step * 520),
          );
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
        const hinting = setTimeout(() => api.hint(), 700);
        return () => {
          clearTimeout(hinting);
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
