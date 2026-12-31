import { handover } from "../../../web/handover.ts";
import type { emptySearch, Interest } from "../../modules/discovery/domain.ts";
import type { Offer } from "../../modules/exchange/domain.ts";
import { maxActiveItems } from "../../modules/item/domain.ts";
import type { Item, ItemId } from "../../modules/item/domain.ts";
import type { Progress, Step } from "../../modules/matching/domain.ts";

export const errorMessages = {
  invalid_tags: "タグを登録できません。1〜20個、それぞれ64字以内で指定してください。",
  item_limit_reached: `未交換の品は1人${maxActiveItems}件までです。`,
  item_not_found:
    "本人の未交換の品が見つかりません。list_itemsで品のIDを確認して指定してください。",
  item_not_offered:
    "公開中の本人の品が見つかりません。list_itemsで状態を確認し、非公開なら本人の同意を得てset_visibilityで公開してください。",
  removal_failed:
    "品を削除できませんでした。品は残っています。少し待ってからもう一度お試しください。",
  item_exchanged: "交換済みの品は変更も削除もできません。",
  capture_unavailable:
    "撮影リンクが無効か期限切れです。prepare_itemで新しい撮影リンクを発行してください。",
  video_missing:
    "動画がまだ届いていません。本人に、撮影リンクで動画を撮って送ってもらってください。",
  video_not_viewed: "先にget_capture_videoで撮影した動画を取得し、内容を最後まで確認してください。",
  stale_confirmation:
    "同意を得た登録案が最新でないか、期限が切れています。review_itemで登録案を作り直し、本人の同意を得てください。",
  search_terms_required:
    "検索する語句またはタグを指定してください。語句を決めずに探す場合はbrowse_itemsを使います。",
  interest_unavailable: "「ほしい」に入れられません。双方の品が公開中か確認してください。",
  target_unavailable: "この品は交換済みか、公開が終わっています。",
  interest_not_found:
    "「ほしい」から外せません。この品が「ほしい」に入っていないか、マッチしてどちらかがすでに返事をしています。",
  proposal_unavailable:
    "返事ができるマッチが見つかりません。list_proposalsで状況を確認してください。",
  already_answered: "このマッチには返事済みです。返事は変更できません。",
} as const;
export const unexpectedFailure = "処理できませんでした。少し待ってからもう一度お試しください。";

export type ErrorCode = keyof typeof errorMessages;

export const itemStatus = {
  private: "非公開",
  listed: "公開中",
  exchanged: "交換済み",
} as const satisfies Record<Item["status"], string>;

const itemUrl = (origin: string, id: ItemId) => new URL("/items/" + id, origin).href;

export const withUrl = <T extends { id: ItemId }>(origin: string, item: T) => ({
  ...item,
  url: itemUrl(origin, item.id),
});

export const describeInterest = (origin: string, interest: Interest) => ({
  ...interest,
  url: itemUrl(origin, interest.targetId),
});

function withoutMedia<T extends Pick<Item, "photo" | "video">>(item: T) {
  const { photo: _photo, video: _video, ...rest } = item;
  return rest;
}

export const describeItem = (origin: string, { preference, ...item }: Item) => ({
  ...withUrl(origin, withoutMedia(item)),
  ...(item.status !== "exchanged" && { preference }),
  status: itemStatus[item.status],
});

const periodicCheck =
  "新しい品が公開されても、マッチしても、返事が来ても、swap-itemから知らせは届きません。本人が望めば、AIの定期確認で知らせられます。準備はprepare_matching_updatesで行います。";

const guidance: Record<Step["stage"], string> = {
  unregistered:
    "交換に出せる品がありません。次にすることは出品です。本人が出したい品を決めたら、prepare_itemで始めます。",
  answering:
    "本人の返事を待っているマッチがあります。list_proposalsで内容を示し、交換するかを本人に決めてもらってください。",
  choosing:
    "この品には、マッチにつながる「ほしい」がありません。マッチにはお互いの「ほしい」が必要なので、本人が選ばないと、待っていてもマッチしません。本人はswipeUrlの画面で、品を見ながら選べます。",
  waiting: `相手の「ほしい」か返事を待っています。${periodicCheck}`,
  exhausted: `この品で新しく選べる品は、今はありません。ほかの利用者が品を公開するのを待つ段階です。${periodicCheck}`,
  unpublished:
    "非公開のため、ほかの利用者には見えず、マッチもしません。公開する場合は本人の同意を得てset_visibilityでsearchable=trueを指定してください。",
};

export function describeSteps(steps: Progress["steps"], origin: string) {
  return steps.map((step) => ({
    message: guidance[step.stage],
    ...(step.stage === "unregistered"
      ? null
      : {
          items: step.items.map(({ id, title }) => ({
            id,
            title,
            ...(step.stage === "choosing"
              ? { swipeUrl: new URL("/items/swipe?item=" + id, origin).href }
              : null),
          })),
        }),
  }));
}

export function searchHint(empty: ReturnType<typeof emptySearch>) {
  if (empty.cause === "no_listings") {
    return "ほかの利用者が公開している品は、まだありません。時間をおいて再検索してください。";
  }
  return [
    "ほかの利用者が公開している品の中に、指定した語句やタグに合うものはありませんでした。",
    empty.asciiTerms
      ? "説明とタグは主に日本語で登録されているため、英語の語句は日本語やカタカナに言い換えてkeywordsに追加してください（例: kettle→ケトル、camera→カメラ）。"
      : "類義語や表記ゆれ（ひらがな・カタカナ・漢字）をkeywordsに追加して再検索してください。",
    empty.requiredTags
      ? "tagsを指定すると、すべてのタグが完全に一致する品だけに絞られるため、外して再検索してください。"
      : "",
    "語句を決めずに探す場合はbrowse_itemsを使います。",
  ].join("");
}

export const noMoreCandidates =
  "この品をほしい人の品で、新しく紹介できるものはありません。excludeItemIdsで指定した品、本人が見送った品、マッチした品などは除いています。この品をほしい人がほかにいる場合もあるため、本人に「ほしい人がいない」とは伝えないでください。";

export const filming = {
  subject: "全体・型番・傷・動く様子をゆっくり映してください。",
  length: "動画は10〜20秒が目安です。",
  privacy:
    "公開すると、ログインした全員に音声ごと見えます。顔・住所・製造番号は映さないでください。",
};

export function answeredStatus({ status, decision }: Pick<Offer, "status" | "decision">) {
  switch (status) {
    case "pending":
      return "相手の返事待ち";
    case "accepted":
      return "交換成立";
    case "declined":
      return decision === "decline"
        ? "終了（「交換しない」と決めた）"
        : "終了（相手が「交換しない」と決めた）";
    case "cancelled":
      return "終了（この交換は選べなくなった）";
  }
}

function matchStatus(offer: Offer) {
  if (offer.status === "pending" && offer.decision === null) {
    return offer.approvals
      ? "本人の返事待ち（相手は「交換する」と決めた）"
      : "本人の返事待ち（相手もまだ決めていない）";
  }
  return answeredStatus(offer);
}

export function describeMatch(origin: string, offer: Offer) {
  const { viewable, ...receive } = withoutMedia(offer.receive);
  return {
    id: offer.id,
    status: matchStatus(offer),
    handover,
    give: withUrl(origin, withoutMedia(offer.give)),
    receive: viewable ? withUrl(origin, receive) : receive,
    matchUrl: new URL("/items/proposals/" + offer.id, origin).href,
  };
}
