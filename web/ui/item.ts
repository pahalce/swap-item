import type { Item } from "../contract.ts";

const letters = new Intl.Segmenter("ja");

export function brief(text: string, limit: number) {
  const all = Array.from(letters.segment(text), ({ segment }) => segment);
  return all.length > limit ? `${all.slice(0, limit).join("")}…` : text;
}

export const nameOf = ({ title, description }: Item) =>
  title ?? (description ? brief(description.trim().split("\n")[0] ?? "", 30) : "名前のない品");

export const quoted = (item: Item) => `「${brief(nameOf(item), 24)}」`;

export const detailsOf = (item: Item) =>
  item.description === nameOf(item) ? null : item.description;

export const firstLetter = (item: Item) =>
  letters.segment(nameOf(item))[Symbol.iterator]().next().value?.segment ?? "";
