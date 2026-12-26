import type { MatchesData, Offer } from "../../contract.ts";
import { nameOf, quoted } from "../../ui/item.ts";
import { inState, othersDecided, rivalsOf, settledBy, stateOf } from "./model.ts";

type Offers = ReadonlyArray<Offer>;
type Stock = MatchesData["stock"];

export const handover = "成立しても、受け渡しはまだできません。";
export const stillNoHandover = "受け渡しの機能は、まだありません。";
export const final = "一度決めると取り消せません。";
export const othersHaveDecided = "相手は「交換する」と決めました";
export const unsent = "送れませんでした。通信を確かめて、もう一度お試しください。";
export const unconfirmed =
  "返事が届いたか確かめられませんでした。通信を確かめて、もう一度お試しください。";
export const overtaken = "相手が先に「交換する」と決めました。あなたの返事はまだ届いていません。";

export function remarkOn(offer: Offer, offers: Offers) {
  const state = stateOf(offer);
  if (state === "unanswered") {
    return othersDecided(offer) ? "あなたの返事で成立" : null;
  }
  if (state !== "closed") {
    return null;
  }
  if (offer.status === "declined") {
    return offer.decision === "decline"
      ? "交換しないと決めました"
      : "相手は交換しないことにしました";
  }
  return settledBy(offer, offers) ? "ほかの交換が成立しました" : "この交換は選べなくなりました";
}

export function consequenceOf(offer: Offer, offers: Offers) {
  const rivals = rivalsOf(offer, offers);
  return [
    othersDecided(offer) ? "決めるとすぐに成立し" : "相手も決めると成立し",
    rivals ? `、同じ品のほかのマッチ${rivals}件は終わります。` : "ます。",
  ].join("");
}

export const beginnings: Record<Stock, { text: string; href: string; label: string }> = {
  ready: {
    text: "お互いの品を「ほしい」と思うと、ここに並びます。",
    href: "/items/swipe",
    label: "スワイプで探す",
  },
  unpublished: {
    text: "登録した品が非公開です。AIに「登録した品を公開して」と伝えると、相手を探せます。",
    href: "/items/mine",
    label: "自分の品を見る",
  },
  none: {
    text: "渡す品を登録しましょう。お互いに「ほしい」と思うと、ここに並びます。",
    href: "/guide",
    label: "使い方を見る",
  },
};

const further: Record<Stock, { href: string; label: string }> = {
  ready: { href: "/items/swipe", label: "スワイプを続ける" },
  unpublished: { href: "/items/mine", label: "次に渡す品を公開する" },
  none: { href: "/guide", label: "次に渡す品を登録する" },
};

export function onwardFrom(offer: Offer, { offers, stock }: MatchesData) {
  const settled = stateOf(offer) === "closed" ? settledBy(offer, offers) : null;
  if (settled) {
    return { href: `/items/proposals/${settled.id}`, label: "成立した交換を見る" };
  }
  const next = inState(offers, "unanswered").find(({ id }) => id !== offer.id);
  return next
    ? { href: `/items/proposals/${next.id}`, label: "次のマッチを決める" }
    : further[stock];
}

export function outcomeOf(offer: Offer, offers: Offers): { title: string; text: string } {
  if (offer.status === "accepted") {
    return {
      title: "交換が成立しました",
      text:
        offer.size === 2
          ? "おめでとうございます。2人とも「交換する」を選びました。"
          : `${offer.size}人で順に渡す交換です。渡す相手と受け取る相手は別の人です。`,
    };
  }
  if (offer.status === "pending") {
    return {
      title: "相手の返事待ちです",
      text: `相手も決めると成立します。${rivalsOf(offer, offers) ? "先にほかの交換が成立すると、これは終わります。" : ""}お知らせは届かないので、ときどき見に来てください。`,
    };
  }
  if (offer.decision === "decline") {
    return { title: "交換しないと決めました", text: "このマッチは終わりました。" };
  }
  const settled = offer.status === "cancelled" ? settledBy(offer, offers) : null;
  if (settled) {
    return {
      title: "ほかの交換が成立しました",
      text:
        settled.give.id === offer.give.id
          ? `${quoted(offer.give)}は${quoted(settled.receive)}と交換します。`
          : `${quoted(offer.receive)}は${quoted(settled.give)}との交換で受け取ります。`,
    };
  }
  return {
    title: "このマッチは終わりました",
    text:
      offer.status === "declined"
        ? "相手は、今回は交換しないことにしました。"
        : "相手の品が先にほかの人と交換されたか、どちらかが「ほしい」や公開をやめました。",
  };
}

export function titleOf(id: string, data: MatchesData | null) {
  const offer = data?.offers.find((candidate) => candidate.id === id);
  return offer ? `${nameOf(offer.receive)}とのマッチ` : "マッチが見つかりません";
}
