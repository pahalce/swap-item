import {
  array,
  boolean,
  integer,
  maxLength,
  maxValue,
  minLength,
  minValue,
  number,
  object,
  optional,
  picklist,
  pipe,
  regex,
  strictObject,
  string,
  uuid,
} from "valibot";
import type { InferOutput } from "valibot";
import { describeStatus, listing, itemView, normalize } from "../item/domain.ts";
import type { Listing } from "../item/domain.ts";
import { match, maxSize } from "../matching/domain.ts";

const pageSize = optional(pipe(number(), integer(), minValue(1), maxValue(20)));
const text = (size: number) => pipe(string(), minLength(1), maxLength(size), regex(/\S/));
export const searchInput = strictObject({
  query: optional(text(200)),
  keywords: optional(pipe(array(text(64)), minLength(1), maxLength(10))),
  tags: optional(listing.entries.tags),
  limit: pageSize,
  offset: optional(pipe(number(), integer(), minValue(0), maxValue(1_000_000))),
});
const id = pipe(string(), uuid());
const excludeItemIds = optional(pipe(array(id), maxLength(200)));
export const interestInput = strictObject({ itemId: id, targetId: id });
export const browseInput = strictObject({
  sort: optional(picklist(["newest", "random"])),
  limit: pageSize,
  excludeItemIds,
});
export const candidatesInput = strictObject({
  itemId: id,
  includeMultiParty: optional(boolean()),
  limit: pageSize,
  excludeItemIds,
});
export const resultItem = object({
  id: string(),
  title: itemView.entries.title,
  description: itemView.entries.description,
  tags: listing.entries.tags,
});
export const interest = object({
  itemId: string(),
  targetId: string(),
  title: itemView.entries.title,
  description: itemView.entries.description,
  tags: listing.entries.tags,
});
export type InterestInput = InferOutput<typeof interestInput>;

const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
const stopWords = new Set([
  "を",
  "に",
  "で",
  "と",
  "な",
  "が",
  "の",
  "は",
  "も",
  "向け",
  "使える",
  "探し",
  "探す",
  "欲しい",
  "たい",
  "です",
  "ます",
  "もの",
  "ください",
  "て",
  "いる",
  "用",
  "する",
]);
export function searchTerms({
  query,
  keywords,
  tags,
  limit,
  offset,
}: InferOutput<typeof searchInput>) {
  const words = query
    ? Array.from(segmenter.segment(query.normalize("NFKC")))
        .filter((part) => part.isWordLike && !stopWords.has(part.segment))
        .map((part) => part.segment)
        .slice(0, 20)
    : [];
  return {
    terms: normalize([...words, ...(keywords ?? [])]),
    tags: normalize(tags ?? []),
    limit: limit ?? 10,
    offset: offset ?? 0,
  };
}

export function searchHint(query: ReturnType<typeof searchTerms>, listingsExist: boolean) {
  if (!listingsExist) {
    return "現在、他の利用者の公開中の品はありません。時間をおいて再検索するか、本人の品を登録して自動探索を待ってください。";
  }
  const ascii = query.terms.some((term) => /^[\u0020-\u007e]+$/u.test(term));
  return [
    "他の利用者の公開中の品はありますが、語句またはタグが一致しませんでした。",
    ascii
      ? "説明とタグは主に日本語で登録されているため、英語の語句は日本語やカタカナに言い換えてkeywordsに追加してください（例: kettle→ケトル、camera→カメラ）。"
      : "類義語や表記ゆれ（ひらがな・カタカナ・漢字）をkeywordsに追加して再検索してください。",
    query.tags.length ? "tagsは完全一致の必須条件なので、外して試してください。" : "",
    "条件なしで一覧する場合はbrowse_itemsを使います。",
  ].join("");
}

export function browseTerms({ sort, limit, excludeItemIds }: InferOutput<typeof browseInput>) {
  return { sort: sort ?? "newest", limit: limit ?? 10, exclude: excludeItemIds ?? [] };
}

type Node = Pick<Listing, "id" | "owner" | "tags" | "criteria" | "interests">;
export type Mine = Omit<Node, "criteria"> & {
  criteria: Listing["criteria"] | null;
  searchable: boolean;
};
export type Candidate = Node &
  Pick<InferOutput<typeof resultItem>, "title" | "description"> & {
    searchable: boolean;
  };

// Walk the "wants" graph backwards from the user's item. Reaching listing X in
// k steps means a chain of k-1 other owners ends with someone who wants the
// user's item, so receiving X would close a cycle of k participants. Each item
// keeps its first (shortest) chain, so a found cycle is real but not every
// cycle is found. Conditions of other users are never returned.
export function exchangeCandidates(
  mine: Mine,
  listings: ReadonlyArray<Candidate>,
  { includeMultiParty, limit, excludeItemIds }: Omit<InferOutput<typeof candidatesInput>, "itemId">,
) {
  const largest = includeMultiParty === false ? 2 : maxSize;
  const reached = new Map<string, number>();
  let frontier: Array<{ item: Pick<Node, "id" | "tags">; owners: Array<string> }> = [
    { item: mine, owners: [mine.owner] },
  ];
  for (let participants = 2; participants <= largest && frontier.length; participants++) {
    const next: typeof frontier = [];
    for (const { item, owners } of frontier) {
      for (const other of listings) {
        if (
          other.id === mine.id ||
          reached.has(other.id) ||
          owners.includes(other.owner) ||
          !match(other, item)
        ) {
          continue;
        }
        reached.set(other.id, participants);
        next.push({ item: other, owners: [...owners, other.owner] });
      }
    }
    frontier = next;
  }
  const excluded = new Set(excludeItemIds);
  const wanted = { criteria: mine.criteria ?? [], interests: mine.interests };
  const ranked = listings
    .flatMap((item) => {
      const participants = reached.get(item.id);
      if (!participants || !item.searchable || excluded.has(item.id)) {
        return [];
      }
      const yours = match(wanted, item);
      return {
        id: item.id,
        title: item.title,
        description: item.description,
        tags: item.tags,
        match: {
          type: participants === 2 ? "direct" : "multi_party",
          participants,
          wantsYourItem: participants === 2,
          matchesYourConditions: yours !== null,
          reason:
            (participants === 2
              ? "相手の希望条件にあなたの品が合います。"
              : `あなたを含む${participants}人の希望条件がつながります。`) +
            (yours
              ? "この品はあなたの条件にも合うため、自動探索で提案される見込みです。"
              : "本人が希望すればregister_interestで交換候補に追加できます。"),
        },
      } as const;
    })
    .sort(
      (a, b) =>
        a.match.participants - b.match.participants ||
        Number(b.match.matchesYourConditions) - Number(a.match.matchesYourConditions) ||
        (a.id < b.id ? -1 : 1),
    );
  const size = limit ?? 10;
  return {
    item: { id: mine.id, ...describeStatus({ ...mine, exchanged: false }) },
    candidates: ranked.slice(0, size),
    hasMore: ranked.length > size,
    ...(ranked.length
      ? null
      : {
          hint: "この品と交換が成立し得る公開中の品は見つかりませんでした。他の利用者の希望条件は日本語タグの完全一致で照合するため、この品のタグが相手の希望と表記違い（英語、カタカナと漢字など）だと一致しません。browse_itemsで他の品のタグを確認し、気に入った品があればregister_interestで交換候補に追加できます。",
        }),
  };
}
