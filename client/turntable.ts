import {
  announce,
  bindDrag,
  bindHold,
  createChange,
  css,
  definePrimitive,
  dragThreshold,
  live,
  prepareAnnouncements,
} from "@ui-sdk/core";
import {
  createVelocityTracker,
  projectDistance,
  rubberBand,
  solveSpring,
} from "@ui-sdk/core/gesture";

export type Decision = "approve" | "decline";
// open: the person has not answered. sending: the answer is on its way.
// waiting: they approved and others have not. The rest mirror the proposal.
export type Phase = "open" | "sending" | "waiting" | "accepted" | "declined";
type Turn = 0 | 1;

type TurntableOptions = {
  /** How many people exchange. One turn moves every item by one seat. */
  seats?: number;
  /** Where the proposal stands when the page is rendered. */
  phase?: string;
  /** What the slider reads out before and after the turn. */
  restText?: string;
  arrivedText?: string;
  /** Sends the answer and resolves with the phase it leads to. */
  onAnswer?: (decision: Decision) => Promise<Phase> | undefined;
};

type TurntableState = {
  turn: Turn;
  // Where the table is while it moves. null while it rests on `turn`.
  offset: number | null;
  phase: Phase;
  sent: Decision | null;
  // A screen reader's click cannot be held, so it answers with a second click.
  armed: Decision | null;
  message: string;
  // Read by `attrs`, which must not reach for options.
  texts: readonly [rest: string | undefined, arrived: string | undefined];
};

const holdDelay = 1400;
const phases: ReadonlyArray<Phase> = ["open", "sending", "waiting", "accepted", "declined"];
const isStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const buzz = (pattern: number | Array<number>) => {
  if ("vibrate" in navigator) {
    navigator.vibrate(pattern);
  }
};

export const turntable = definePrimitive({
  name: "turntable",
  options: {
    seats: "number",
    phase: "string",
    restText: "string",
    arrivedText: "string",
    onAnswer: "action",
  },
  state: (options: TurntableOptions): TurntableState => {
    const phase = phases.find((value) => value === options.phase) ?? "open";
    return {
      turn: phase === "waiting" || phase === "accepted" ? 1 : 0,
      offset: null,
      phase,
      sent: null,
      armed: null,
      message: "",
      texts: [options.restText, options.arrivedText],
    };
  },
  live: ["offset"],
  api: (context) => {
    const { store } = context;
    const change = createChange(context);
    const tracker = createVelocityTracker();
    let frame = 0;
    // Whether a pointer or a key is behind the next click. A screen reader's has neither.
    let pressed = false;
    let stopDrag: (() => void) | undefined;
    const position = () => store.get().offset ?? store.get().turn;
    const halt = () => cancelAnimationFrame(frame);
    context.onDestroy(() => {
      halt();
      stopDrag?.();
    });

    // One spring moves the table for a drag, a key, a click, an agent and the finale.
    function glide(
      target: number,
      { speed = 0, response = 0.55, damping = 0.74 } = {},
      done?: () => void,
    ) {
      halt();
      const finish = () => {
        store.set({ offset: null });
        done?.();
      };
      if (isStill()) {
        finish();
        return;
      }
      const spring = solveSpring(response, damping, position() - target, speed);
      const start = performance.now();
      const tick = () => {
        const time = performance.now() - start;
        const distance = spring.position(time);
        if (Math.abs(distance) < 0.001 && Math.abs(spring.velocity(time)) < 0.00002) {
          finish();
          return;
        }
        store.set({ offset: target + distance });
        frame = requestAnimationFrame(tick);
      };
      tick();
    }

    function turnTo(turn: Turn, reason: string, event?: Event, speed = 0) {
      if (turn !== store.get().turn) {
        change("turn", turn, { reason, event });
        store.set({ armed: null, message: "" });
        buzz(8);
      }
      glide(turn, { speed });
    }

    async function answer(decision: Decision) {
      const { phase } = store.get();
      if (phase !== "open") {
        return;
      }
      store.set({ phase: "sending", sent: decision, armed: null, message: "" });
      buzz([12, 40, 24]);
      try {
        const next = await context.options().onAnswer?.(decision);
        if (!next) {
          throw new Error("回答を送れませんでした。もう一度お試しください。");
        }
        store.set({ phase: next, turn: next === "declined" ? 0 : 1 });
        if (next === "accepted") {
          // A whole number of rounds ends on the same seats it started from.
          store.set({ offset: 1 });
          const seats = context.options().seats ?? 2;
          glide(1 + seats, { response: 2.1, damping: 1 });
          buzz([20, 60, 20, 60, 60]);
        } else {
          glide(store.get().turn);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        store.set({ phase: "open", sent: null, message });
      }
    }

    return {
      answer,
      pressing: (value: boolean) => {
        pressed = value;
      },
      canHold: (decision: Decision) =>
        store.get().phase === "open" && (decision === "decline" || store.get().turn === 1),
      turnTable: (forward: boolean) => turnTo(forward ? 1 : 0, "imperative"),
      toggle: (event?: Event) => turnTo(store.get().turn ? 0 : 1, "press", event),
      // A press too short to be a hold. It turns the table first, then explains itself.
      press(decision: Decision, event?: Event) {
        const held = pressed;
        pressed = false;
        const { phase, turn, armed } = store.get();
        if (phase !== "open") {
          return;
        }
        if (decision === "approve" && turn === 0) {
          turnTo(1, "press", event);
          return;
        }
        const label = decision === "approve" ? "承認" : "辞退";
        if (held) {
          store.set({ message: `長押しで${label}します。回答は取り消せません。` });
          return;
        }
        if (armed === decision) {
          void answer(decision);
          return;
        }
        store.set({
          armed: decision,
          message: `もう一度押すと${label}します。回答は取り消せません。`,
        });
      },
      keydown(event: KeyboardEvent) {
        const forward = ["ArrowRight", "ArrowUp", "End"].includes(event.key);
        if (!forward && !["ArrowLeft", "ArrowDown", "Home"].includes(event.key)) {
          return;
        }
        event.preventDefault();
        turnTo(forward ? 1 : 0, "keyboard", event);
      },
      grab(event: PointerEvent, el: HTMLElement) {
        if (event.button !== 0) {
          return;
        }
        stopDrag?.();
        const before = store.get().turn;
        // The front item keeps up with the finger, unless the way is longer than the stage.
        const arc = (2 * Math.PI) / (context.options().seats ?? 2);
        const span = Math.min(el.clientWidth * 0.5, 250 * arc);
        let from = position();
        const at = (x: number) => from - (x - event.clientX) / span;
        const hold = (value: number) => {
          const inside = Math.min(1, Math.max(0, value));
          const over = value - inside;
          return inside + (Math.sign(over) * rubberBand(Math.abs(over) * span, 70)) / span;
        };
        tracker.reset();
        stopDrag = bindDrag(el, event, {
          threshold: dragThreshold,
          cancelOnEscape: true,
          onStart: () => {
            halt();
            from = position();
          },
          onMove: ({ x, event: move }) => {
            tracker.add(move.timeStamp, x);
            store.set({ offset: hold(at(x)) });
          },
          onEnd: (end, canceled) => {
            if (store.get().offset === null) {
              return;
            }
            const speed = canceled ? 0 : -tracker.velocity(end.timeStamp) / span;
            const landing = position() + projectDistance(speed, 0.994);
            turnTo(canceled ? before : landing >= 0.5 ? 1 : 0, "drag", end, speed);
          },
        });
      },
      // A small push on arrival shows that the table turns.
      nudge() {
        const { phase, turn, offset } = store.get();
        if (phase === "open" && turn === 0 && offset === null && !isStill()) {
          glide(0, { speed: 0.0022, response: 1, damping: 0.5 });
        }
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "group",
      attrs: (state) => ({
        "data-phase": state.phase,
        "data-sent": state.sent ?? undefined,
        "data-arrived": state.turn === 1 ? "" : undefined,
      }),
      live: live((state) => ({
        "data-moving": state.offset === null ? undefined : "",
        style: css({
          "--turn": String(state.offset ?? state.turn),
          "--hold": `${holdDelay}ms`,
        }),
      })),
      bind: (el, { api, store }) => {
        prepareAnnouncements(el.ownerDocument);
        const seen = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              seen.disconnect();
              api.nudge();
            }
          },
          { threshold: 0.6 },
        );
        seen.observe(el);
        // The item that arrives comes alive: its video plays only in front of the person.
        const video = el.querySelector<HTMLVideoElement>("video[data-arrives]");
        let { turn, phase } = store.get();
        const stop = store.subscribe(() => {
          const next = store.get();
          if (next.turn !== turn) {
            turn = next.turn;
            if (turn === 1 && !isStill()) {
              // Autoplay can be refused. The still frame is a fine fallback.
              video?.play().catch(() => undefined);
            } else {
              video?.pause();
            }
          }
          if (next.phase !== phase) {
            phase = next.phase;
            const text = el.querySelector(`[data-when~="${phase}"]`)?.textContent;
            if (text) {
              announce(text.replaceAll(/\s+/gu, " ").trim());
            }
          }
        });
        return () => {
          seen.disconnect();
          stop();
        };
      },
    }),
    stage: slot({
      role: "slider",
      focus: "tab-stop",
      keys: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"],
      attrs: (state, { id }) => ({
        id: `${id}-stage`,
        tabindex: "0",
        "aria-valuemin": "0",
        "aria-valuemax": "1",
        "aria-valuenow": String(state.turn),
        "aria-valuetext": state.texts[state.turn],
        // Horizontal drags turn the table. Vertical ones still scroll the page.
        style: css({ "touch-action": "pan-y", "user-select": "none" }),
      }),
      on: {
        keydown: (event, { api }) => api.keydown(event),
        pointerdown: (event, { el, api }) => {
          if (el) {
            api.grab(event, el);
          }
        },
        click: (event, { api }) => api.toggle(event),
        dragstart: (event) => event.preventDefault(),
      },
    }),
    approve: slot({
      attrs: (state) => ({
        type: "button",
        "aria-disabled": state.phase === "open" ? undefined : "true",
      }),
      press: ({ api }, event) => api.press("approve", event),
      bind: (el, { api }) => holdToAnswer(el, "approve", api),
    }),
    decline: slot({
      attrs: (state) => ({
        type: "button",
        "aria-disabled": state.phase === "open" ? undefined : "true",
      }),
      press: ({ api }, event) => api.press("decline", event),
      bind: (el, { api }) => holdToAnswer(el, "decline", api),
    }),
    message: slot({
      role: "status",
      bind: (el, { store }) => {
        const show = () => {
          const { message } = store.get();
          if (el.textContent !== message) {
            el.textContent = message;
          }
        };
        show();
        return store.subscribe(show);
      },
    }),
  }),
  // An agent may show the exchange by turning the table. Answering stays with the person.
  agent: { actions: ["turnTable"] },
});

function holdToAnswer(
  el: HTMLElement,
  decision: Decision,
  api: {
    canHold: (decision: Decision) => boolean;
    pressing: (value: boolean) => void;
    answer: (decision: Decision) => Promise<void>;
  },
) {
  return bindHold(el, {
    delay: holdDelay,
    tolerance: 40,
    disabled: () => !api.canHold(decision),
    onPress: () => api.pressing(true),
    // A held or canceled press sends no click to clear it.
    onEnd: ({ held, canceled }) => api.pressing(!held && !canceled),
    onHold: () => void api.answer(decision),
  });
}
