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

export const stayOpenUnless =
  (meant: (pressedAt: number) => boolean, onOpenChange: (open: boolean) => void) =>
  (open: boolean, details: { reason: string; event?: Event; cancel: () => void }) => {
    const pressedAway = details.reason === "outside-press" || details.reason === "trigger-press";
    if (!open && pressedAway && details.event && !meant(details.event.timeStamp)) {
      details.cancel();
      return;
    }
    onOpenChange(open);
  };
