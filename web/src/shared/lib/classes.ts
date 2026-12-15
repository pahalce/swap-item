// Joins class names, skipping the ones a condition turned off.
export function classes(...names: ReadonlyArray<string | false | undefined>) {
  return names.filter(Boolean).join(" ");
}
