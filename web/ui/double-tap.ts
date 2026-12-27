import { useCallback, useEffect, useRef } from "react";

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
