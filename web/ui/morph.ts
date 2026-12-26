import { flushSync } from "react-dom";

const interruptedByNextTransition = () => undefined;

export function morph(update: () => void) {
  if (!("startViewTransition" in document)) {
    update();
    return;
  }
  const { ready, finished } = document.startViewTransition(() => flushSync(update));
  ready.catch(interruptedByNextTransition);
  finished.catch(interruptedByNextTransition);
}
