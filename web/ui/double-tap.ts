import { useCallback, useEffect, useRef } from "react";

export const doubleTapMs = 500;

export function useNoDoubleTap() {
  const shown = useRef(-Infinity);
  useEffect(() => {
    shown.current = performance.now();
  }, []);
  return useCallback((pressedAt: number) => pressedAt - shown.current >= doubleTapMs, []);
}
