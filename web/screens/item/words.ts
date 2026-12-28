import type { ItemData, Relation, Standing } from "../../contract.ts";
import type { buttonStyle } from "../../ui/button.ts";
import { nameOf } from "../../ui/item.ts";
import { unsent } from "../matches/words.ts";
import { matchStatus, toStart, wantsYours } from "../swipe/words.ts";

export const missing = {
  title: "この品は見られません",
  text: "この品は交換済みか、公開が終わっています。",
};

export const titleOf = ({ opened }: ItemData) => (opened ? nameOf(opened.item) : missing.title);

export const problems = {
  unsent,
  unconfirmed:
    "「ほしい」に入ったか確かめられませんでした。通信を確かめて、もう一度お試しください。",
  offer_gone: "選んだ渡す品は、もう交換に出せません。",
  signed_out: "ログインの有効期限が切れました。ログインして、もう一度お試しください。",
};
export type Problem = keyof typeof problems;

type Outcome = {
  title: string;
  text: string;
  next: { look: Parameters<typeof buttonStyle>[0]; href: string; label: string };
};

const matchPage = (proposalId: string) => `/items/proposals/${proposalId}`;
const keepLookingWith = (offerId: string) =>
  ({
    look: "ink",
    href: `/items/swipe?${new URLSearchParams({ item: offerId }).toString()}`,
    label: "スワイプで探す",
  }) as const;

export function noteOn(standing: Standing) {
  switch (standing.stage) {
    case "matched":
      return matchStatus(standing);
    case "liked":
      return "「ほしい」に入っています";
    case "declined":
      return "もうマッチしません";
    case "open":
      return standing.wantsYours ? wantsYours : null;
  }
}

export function outcomeOf(
  standing: Exclude<Standing, { stage: "open" }>,
  offerId: string,
): Outcome {
  switch (standing.stage) {
    case "matched":
      return standing.answered
        ? {
            title: "相手の返事待ちです",
            text: "あなたは「交換する」と決めました。相手も決めると成立します。",
            next: { look: "ink", href: matchPage(standing.proposalId), label: "マッチを見る" },
          }
        : {
            title: "マッチしています",
            text: "お互いに「ほしい」品です。交換するかは、まだ決まっていません。",
            next: {
              look: "trade",
              href: matchPage(standing.proposalId),
              label: "交換するか決める",
            },
          };
    case "liked":
      return {
        title: "「ほしい」に入っています",
        text: "相手もあなたの品をほしい時にマッチします。お知らせは届かないので、ときどき「マッチ」を見に来てください。",
        next: keepLookingWith(offerId),
      };
    case "declined":
      return {
        title: "この2品は、もうマッチしません",
        text: "前のマッチで、どちらかが「交換しない」と決めました。",
        next: keepLookingWith(offerId),
      };
  }
}

export function outcomeWithoutOffer(
  relation: Exclude<Relation, { kind: "mine" | "dealable" }>,
): Outcome {
  if (relation.kind === "exchanged") {
    return {
      title: "交換が成立しました",
      text: "2人とも「交換する」を選びました。",
      next: { look: "ink", href: matchPage(relation.proposalId), label: "マッチを見る" },
    };
  }
  return relation.unpublished
    ? {
        title: "渡す品が非公開です",
        text: "AIに「登録した品を公開して」と伝えると、この品を「ほしい」に入れられます。",
        next: { look: "ink", href: "/items/mine", label: "自分の品を見る" },
      }
    : {
        title: toStart.title,
        text: `登録すると、この品を「ほしい」に入れられます。${toStart.text}`,
        next: { look: "ink", ...toStart.next },
      };
}
