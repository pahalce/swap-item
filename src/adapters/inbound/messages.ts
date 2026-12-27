import type { Draft } from "../../modules/capture/domain.ts";
import type { emptySearch } from "../../modules/discovery/domain.ts";
import type { Offer } from "../../modules/exchange/domain.ts";
import { maxActiveItems } from "../../modules/item/domain.ts";
import type { Item } from "../../modules/item/domain.ts";

export const errorMessages = {
  invalid_tags: "正規化後のタグが不正です。タグは1〜20個、各64字以内にしてください。",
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
    "撮影がまだ確定していません。本人に撮影リンクで動画を撮って確定してもらってください。",
  video_not_viewed: "先にget_capture_videoで撮影した動画を取得し、内容を最後まで確認してください。",
  stale_confirmation: "確認内容が古いか期限切れです。最新の登録案と本人の同意を確認してください。",
  search_terms_required:
    "検索する語句またはタグを指定してください。語句を決めずに探す場合はbrowse_itemsを使います。",
  interest_unavailable: "「ほしい」に入れられません。双方の品が公開中か確認してください。",
  target_unavailable: "この品は交換済みか、公開が終わっています。",
  interest_not_found:
    "「ほしい」から外せる品がありません。すでにどちらかが返事をしたマッチは、返事をするまで残ります。",
  proposal_unavailable: "返事のできるマッチがありません。",
  already_answered: "このマッチには返事済みです。返事は変更できません。",
} as const;
export const unexpectedFailure = "処理できませんでした。少し待ってからもう一度お試しください。";

export type ErrorCode = keyof typeof errorMessages;

export function describeItem(item: Item) {
  return {
    ...item,
    nextActions:
      item.status === "private"
        ? [
            {
              action: "set_visibility",
              message:
                "非公開のため、ほかの利用者には見えず、マッチもしません。公開する場合は本人の同意を得てset_visibilityでsearchable=trueを指定してください。",
            },
          ]
        : [],
  };
}

export function searchHint(empty: ReturnType<typeof emptySearch>) {
  if (empty.cause === "no_listings") {
    return "現在、他の利用者の公開中の品はありません。時間をおいて再検索するか、本人の品を公開して、「ほしい」と思う相手が現れるのを待ってください。";
  }
  return [
    "他の利用者の公開中の品はありますが、語句またはタグが一致しませんでした。",
    empty.asciiTerms
      ? "説明とタグは主に日本語で登録されているため、英語の語句は日本語やカタカナに言い換えてkeywordsに追加してください（例: kettle→ケトル、camera→カメラ）。"
      : "類義語や表記ゆれ（ひらがな・カタカナ・漢字）をkeywordsに追加して再検索してください。",
    empty.requiredTags ? "tagsは完全一致の必須条件なので、外して試してください。" : "",
    "語句を決めずに一覧する場合はbrowse_itemsを使います。",
  ].join("");
}

export const noMoreCandidates =
  "この品をほしい人の品のうち、本人がこれから決めるものは、ほかにありません。excludeItemIdsの品、見送った品、マッチ済みの品などは除いているため、ほしい人がいないとは限りません。マッチはlist_proposalsで確認できます。ほかの品を探す場合は、browse_itemsやsearch_itemsで本人がほしい品を探し、希望すればregister_interestで「ほしい」に入れてください。";

export function draftVisibility(draft: Draft) {
  return draft.searchable ? "ログインした利用者に公開" : "本人だけ";
}

export function withVideoLinks(origin: string, offers: ReadonlyArray<Offer>) {
  return offers.map((given) => {
    const offer = {
      ...given,
      proposalUrl: new URL("/items/proposals/" + given.id, origin).href,
    };
    return offer.receive.video && (offer.status === "pending" || offer.status === "accepted")
      ? {
          ...offer,
          receive: {
            ...offer.receive,
            videoUrl: new URL("/items/watch/" + offer.receive.id, origin).href,
          },
        }
      : offer;
  });
}
