import type { DealtCard, LikedCard } from "./client.ts";

// Why this card may lead to an exchange, in one line. Most cards have no reason yet, and
// then nothing is said.
export function linkOf({ wantsYours, wanted }: DealtCard) {
  if (!wantsYours) {
    return null;
  }
  return wanted ? "お互いに「ほしい」品です" : "相手はあなたの品がほしい";
}

export function statusOf(card: LikedCard) {
  if (card.proposalId) {
    return "マッチしています";
  }
  return card.ended ? "前のマッチは終わりました" : linkOf(card);
}

export const wishOf = ({ wantsYours, wanted }: DealtCard) =>
  wanted && !wantsYours ? "あなたの希望に合う品です" : null;

export function outlookOf({ wantsYours, wanted }: DealtCard) {
  if (wantsYours && wanted) {
    return "お互いに「ほしい」品です。選ぶと、交換するかを決められます。";
  }
  if (wanted) {
    return "あなたの交換条件に合う品です。相手もあなたの品をほしい時にマッチします。";
  }
  if (wantsYours) {
    return "選ぶと、その場でマッチします。交換するかは、その後で決められます。";
  }
  return "選んでおくと、相手もあなたの品をほしい時にマッチします。";
}
