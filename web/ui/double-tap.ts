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

type CloseDetails = { reason: string; event?: Event; cancel: () => void };

export function useNoDoubleTapClose(open: boolean, onOpenChange: (open: boolean) => void) {
  const meant = useNoDoubleTap(open);
  const content = useRef<HTMLDivElement>(null);
  const focusContentAfterPress = () => setTimeout(() => content.current?.focus());
  return {
    onOpenChange: (next: boolean, { reason, event, cancel }: CloseDetails) => {
      const closedByPress = !next && (reason === "outside-press" || reason === "trigger-press");
      if (closedByPress && event !== undefined && !meant(event.timeStamp)) {
        cancel();
        focusContentAfterPress();
      } else {
        onOpenChange(next);
      }
    },
    content: { ref: content, onClickCapture: ignoreUnless(meant) },
  };
}
