import type { DealtCard, LikedCard } from "./client.ts";

export const wantsYours = "相手はあなたの品がほしい";

export function statusOf(card: LikedCard) {
  if (card.proposalId) {
    return "マッチしています";
  }
  return card.ended ? "前のマッチは終わりました" : "相手の「ほしい」を待っています";
}

export const outlookOf = ({ wantsYours }: DealtCard) =>
  wantsYours
    ? "選ぶと、その場でマッチします。交換するかは、その後で決められます。"
    : "選んでおくと、相手もあなたの品をほしい時にマッチします。";
