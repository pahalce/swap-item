import { useState } from "react";

export function useLastWhileClosing<T>(value: T | null) {
  const [last, setLast] = useState(value);
  if (value && value !== last) {
    setLast(value);
  }
  return value ?? last;
}
