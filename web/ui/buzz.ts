export function buzz(pattern: number | Array<number>) {
  if ("vibrate" in navigator) {
    navigator.vibrate(pattern);
  }
}
