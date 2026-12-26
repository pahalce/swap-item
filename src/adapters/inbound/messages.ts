import type { Draft } from "../../modules/capture/domain.ts";
import type { emptySearch, exchangeCandidates } from "../../modules/discovery/domain.ts";
import type { Offer } from "../../modules/exchange/domain.ts";
import { maxActiveItems } from "../../modules/item/domain.ts";
import type { Item, Tags } from "../../modules/item/domain.ts";

// Everything an agent or its user reads is worded here. The modules return codes
// and structured facts, so wording can change without touching rules or stored data.
export const errorMessages = {
  publish_requires_conditions:
    "検索への公開を指定するには交換条件(alternatives)も指定してください。",
  invalid_tags: "正規化後のタグが不正です。タグは1〜20個、各64字以内にしてください。",
  invalid_criteria: "正規化後の条件が不正です。条件は1〜10組、各タグ64字以内にしてください。",
  item_limit_reached: `未交換の品は1人${maxActiveItems}件までです。`,
  item_not_found:
    "本人の未交換の品が見つかりません。list_itemsで品のIDを確認して指定してください。",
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
    "検索する語句またはタグを指定してください。条件なしで探す場合はbrowse_itemsを使います。",
  interest_unavailable: "交換候補に追加できません。双方の品と条件を確認してください。",
  target_unavailable: "この品は交換済みか、公開が終わっています。",
  interest_not_found: "解除できる候補がありません。",
  proposal_unavailable: "回答できる提案がありません。",
  already_answered: "この提案には回答済みです。回答は変更できません。",
} as const;
export type ErrorCode = keyof typeof errorMessages;

// Explain what the service will do with the item, so an agent can tell its user
// whether registration is complete and which step is missing.
function nextActions(status: Item["status"]) {
  if (status === "draft") {
    return [
      {
        action: "set_conditions",
        message:
          "交換条件が未設定のため、自動探索と他の利用者の検索の対象外です。希望メモを参考に、具体的な品や許容範囲を本人に確認し、set_conditionsで設定してください。",
      },
    ];
  }
  if (status === "private") {
    return [
      {
        action: "publish",
        message:
          "自動探索の対象ですが、他の利用者の検索には表示されません。公開する場合は本人の同意を得てset_conditionsでsearchable=trueを指定してください。",
      },
    ];
  }
  return [];
}

export function describeItem(item: Item) {
  return {
    ...item,
    criteria: item.status === "draft" ? null : item.criteria,
    exchanged: item.status === "exchanged",
    searchable: item.status === "listed",
    nextActions: nextActions(item.status),
  };
}

export function conditionWarnings(unmatched: ReadonlyArray<Tags>) {
  if (!unmatched.length) {
    return {};
  }
  return {
    warnings: [
      {
        code: "no_matching_listings",
        alternatives: unmatched,
        message:
          "次の希望に一致する他の利用者の公開中の品は現在ありません。条件は日本語タグの完全一致で照合するため、英語や表記ゆれのタグは一致しません。browse_itemsやsearch_itemsで実際のタグを確認し、本人に確認したうえでset_conditionsで見直してください。非公開の品や今後登録される品には一致する可能性があります。",
      },
    ],
  };
}

// The same reason, said to the person on the web rather than to their agent.
export function matchedBecause({ matched }: Offer) {
  return matched.kind === "criteria"
    ? `あなたの希望「${matched.tags.join("・")}」に合っています。`
    : matched.kind === "interest"
      ? "あなたが交換候補に入れた品です。"
      : matched.text;
}

function describeOffer({ matched, ...offer }: Offer) {
  return {
    ...offer,
    reason:
      matched.kind === "criteria"
        ? `希望条件「${matched.tags.join("・")}」を受け取る品がすべて満たしています。`
        : matched.kind === "interest"
          ? "商品検索でこの品を交換候補に追加しています。"
          : matched.text,
  };
}

export function searchHint(empty: ReturnType<typeof emptySearch>) {
  if (empty.cause === "no_listings") {
    return "現在、他の利用者の公開中の品はありません。時間をおいて再検索するか、本人の品を登録して自動探索を待ってください。";
  }
  return [
    "他の利用者の公開中の品はありますが、語句またはタグが一致しませんでした。",
    empty.asciiTerms
      ? "説明とタグは主に日本語で登録されているため、英語の語句は日本語やカタカナに言い換えてkeywordsに追加してください（例: kettle→ケトル、camera→カメラ）。"
      : "類義語や表記ゆれ（ひらがな・カタカナ・漢字）をkeywordsに追加して再検索してください。",
    empty.requiredTags ? "tagsは完全一致の必須条件なので、外して試してください。" : "",
    "条件なしで一覧する場合はbrowse_itemsを使います。",
  ].join("");
}

export function describeCandidates({
  item,
  candidates,
  hasMore,
}: ReturnType<typeof exchangeCandidates>) {
  // register_interest is refused while the user's own item has no conditions.
  const add =
    item.status === "draft"
      ? "set_conditionsで本人の品の条件を設定した後、register_interestで交換候補に追加できます。"
      : "register_interestで交換候補に追加できます。";
  return {
    item: { ...item, nextActions: nextActions(item.status) },
    candidates: candidates.map((candidate) => ({
      ...candidate,
      match: {
        ...candidate.match,
        reason:
          (candidate.match.participants === 2
            ? "相手の希望条件にあなたの品が合います。"
            : `あなたを含む${candidate.match.participants}人の希望条件がつながります。`) +
          (candidate.match.matchesYourConditions
            ? "この品はあなたの条件にも合うため、自動探索で提案される見込みです。"
            : "本人が希望すれば" + add),
      },
    })),
    hasMore,
    ...(candidates.length
      ? null
      : {
          hint:
            "この品と交換が成立し得る公開中の品は見つかりませんでした。他の利用者の希望条件は日本語タグの完全一致で照合するため、この品のタグが相手の希望と表記違い（英語、カタカナと漢字など）だと一致しません。browse_itemsで他の品のタグを確認し、気に入った品があれば" +
            add,
        }),
  };
}

export function draftVisibility(draft: Draft) {
  return draft.searchable
    ? "ログインした利用者に公開"
    : draft.alternatives
      ? "本人と、この品を受け取る提案の相手"
      : "本人だけの下書き";
}

export function withVideoLinks(origin: string, offers: ReadonlyArray<Offer>) {
  return offers.map(describeOffer).map((described) => {
    // Where the person can watch the video and answer without the agent.
    const offer = {
      ...described,
      proposalUrl: new URL("/items/proposals/" + described.id, origin).href,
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
