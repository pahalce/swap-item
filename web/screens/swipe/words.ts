import type { DealtCard, LikedCard } from "../../contract.ts";

export const wantsYours = "相手はあなたの品がほしい";

export const toDecide = ({ match }: LikedCard) => match?.answered === false;

export function statusOf(card: LikedCard) {
  if (card.match) {
    return card.match.answered ? "相手の返事待ち" : "あなたが決めるマッチ";
  }
  return card.ended ? "前のマッチは終わりました" : "相手の「ほしい」を待っています";
}

export const outlookOf = ({ wantsYours }: Pick<DealtCard, "wantsYours">) =>
  `${wantsYours ? "選ぶと、その場でマッチします。" : "選んでおくと、相手もあなたの品をほしい時にマッチします。"}交換するかは、その後で決められます。`;
