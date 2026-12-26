import type { State } from "./model.ts";

const decided = new Map<string, boolean>();
const keyOf = (id: string, state: State) => `match-${id}:${state}`;

function rememberInBrowser(id: string, state: State) {
  try {
    const key = `match-${id}`;
    const seen = localStorage.getItem(key) === state;
    localStorage.setItem(key, state);
    return !seen;
  } catch {
    return false;
  }
}

export function isFirstSight(id: string, state: State) {
  const key = keyOf(id, state);
  const known = decided.get(key);
  if (known !== undefined) {
    return known;
  }
  const first = rememberInBrowser(id, state);
  decided.set(key, first);
  return first;
}

export function endFirstSight(id: string, state: State) {
  decided.set(keyOf(id, state), false);
}
