const stillnessPx = 10;

function watchTransitions() {
  let running: ViewTransition | null = null;
  const start = document.startViewTransition.bind(document);
  document.startViewTransition = (update) => {
    const transition = start(update);
    const end = () => {
      if (running === transition) {
        running = null;
      }
    };
    running = transition;
    transition.finished.then(end, end);
    return transition;
  };
  return () => running ?? document.activeViewTransition ?? null;
}

const swallowedBySafari = ({ target }: Event) => target === document.documentElement;

export function pressThroughTransition() {
  if (!("startViewTransition" in document)) {
    return;
  }
  const runningTransition = watchTransitions();
  let press: { x: number; y: number; over: Promise<void>; released: boolean } | null = null;

  addEventListener(
    "pointerdown",
    (event) => {
      const transition = event.isTrusted && swallowedBySafari(event) ? runningTransition() : null;
      if (!transition) {
        press = event.isTrusted ? null : press;
        return;
      }
      const { clientX: x, clientY: y } = event;
      transition.skipTransition();
      const over = transition.finished.catch(() => undefined).then(() => undefined);
      const started = { x, y, over, released: false };
      press = started;
      void over.then(() => {
        if (!started.released) {
          document.elementFromPoint(x, y)?.dispatchEvent(new PointerEvent("pointerdown", event));
        }
      });
    },
    { capture: true },
  );
  const release = () => {
    if (press) {
      press.released = true;
    }
  };
  addEventListener("pointerup", release, { capture: true });
  addEventListener("pointercancel", release, { capture: true });
  addEventListener("click", (event) => {
    if (!press || !swallowedBySafari(event)) {
      return;
    }
    const { x, y, over } = press;
    press = null;
    if (Math.hypot(event.clientX - x, event.clientY - y) < stillnessPx) {
      void over.then(() =>
        document
          .elementFromPoint(x, y)
          ?.closest<HTMLElement>("a,button,summary,[data-place=top]")
          ?.click(),
      );
    }
  });
}
