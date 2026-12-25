import type { DealtCard } from "./client.ts";

// Why this card may lead to an exchange, in one line. Most cards have no reason yet, and
// then nothing is said.
export function linkOf({ participants, wanted }: DealtCard) {
  if (participants === 2) {
    return wanted ? "お互いの希望が合っています" : "相手があなたの品を希望しています";
  }
  if (participants) {
    return `${participants}人で交換がつながります`;
  }
  return null;
}

export const wishOf = ({ participants, wanted }: DealtCard) =>
  wanted && participants !== 2 ? "あなたの希望に合う品です" : null;

// What choosing it would lead to. The search also follows the conditions of the user's item,
// so it finds a wanted item whether or not it is chosen here.
export function outlookOf({ participants, wanted }: DealtCard) {
  if (participants && wanted) {
    return "あなたの交換条件に合うため、候補に入れなくても提案される見込みです。";
  }
  if (wanted) {
    return "あなたの交換条件に合うため、すでに交換相手を探しています。";
  }
  if (participants === 2) {
    return "候補に入れると、交換が提案される見込みです。";
  }
  if (participants) {
    return `候補に入れると、あなたを含む${participants}人の希望が輪になり、交換が提案される見込みです。`;
  }
  return "候補に入れておくと、交換できる組み合わせを15分ごとに探します。";
}
