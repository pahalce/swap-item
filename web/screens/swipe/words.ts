import type { DealtCard, LikedCard } from "../../contract.ts";

export const wantsYours = "相手はあなたの品がほしい";

export const toDecide = ({ match }: LikedCard) => match?.answered === false;

export const toStart = {
  title: "まず、渡す品を登録しましょう",
  text: "ChatGPTやMuseに「出品したい」と伝えて、届いたリンクで動画を撮るだけです。",
  next: { href: "/guide", label: "使い方を見る" },
};

export const matchStatus = ({ answered }: { answered: boolean }) =>
  answered ? "相手の返事待ち" : "あなたが決めるマッチ";

export function statusOf(card: LikedCard) {
  if (card.match) {
    return matchStatus(card.match);
  }
  return card.ended ? "前のマッチは終わりました" : "相手の「ほしい」を待っています";
}

export const outlookOf = ({ wantsYours }: Pick<DealtCard, "wantsYours">) =>
  `${wantsYours ? "選ぶと、その場でマッチします。" : "選んでおくと、相手もあなたの品をほしい時にマッチします。"}交換するかは、その後で決められます。`;
