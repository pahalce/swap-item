import { useCallback, useEffect, useRef } from "react";

export const doubleTapMs = 500;

export function useNoDoubleTap(open = true) {
  const shown = useRef(-Infinity);
  useEffect(() => {
    if (open) {
      shown.current = performance.now();
    }
  }, [open]);
  return useCallback((pressedAt: number) => pressedAt - shown.current >= doubleTapMs, []);
}
