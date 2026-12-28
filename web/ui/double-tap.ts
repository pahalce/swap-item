import { useCallback, useEffect, useRef } from "react";
import type { MouseEvent } from "react";

export const doubleTapMs = 500;

export function useNoDoubleTap(showing: string | boolean | null = true) {
  const shown = useRef(-Infinity);
  useEffect(() => {
    if (showing) {
      shown.current = performance.now();
    }
  }, [showing]);
  return useCallback((pressedAt: number) => pressedAt - shown.current >= doubleTapMs, []);
}

export const ignoreUnless = (meant: (pressedAt: number) => boolean) => (event: MouseEvent) => {
  if (!meant(event.timeStamp)) {
    event.preventDefault();
    event.stopPropagation();
  }
};

export function cancelCloseUnless(
  meant: (pressedAt: number) => boolean,
  open: boolean,
  { reason, event, cancel }: { reason: string; event?: Event; cancel: () => void },
) {
  const closedByPress = !open && (reason === "outside-press" || reason === "trigger-press");
  const canceled = closedByPress && event !== undefined && !meant(event.timeStamp);
  if (canceled) {
    cancel();
  }
  return canceled;
}
