export function firstTime(key: string, value: string) {
  try {
    const first = localStorage.getItem(key) !== value;
    localStorage.setItem(key, value);
    return first;
  } catch {
    return false;
  }
}
