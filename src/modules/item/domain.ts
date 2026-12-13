import type { InferOutput } from "valibot";
import {
  array,
  boolean,
  maxLength,
  minLength,
  nullable,
  number,
  object,
  optional,
  omit,
  pipe,
  regex,
  strictObject,
  string,
  url,
  uuid,
} from "valibot";

export const maxActiveItems = 20;

const text = (max: number) => pipe(string(), minLength(1), maxLength(max), regex(/\S/));
const tags = pipe(array(text(64)), minLength(1), maxLength(20));
const criteria = pipe(array(tags), minLength(1), maxLength(10));
const photo = pipe(string(), url(), regex(/^https:\/\//), maxLength(2048));
export const registerItem = strictObject({
  description: optional(text(1000)),
  preference: optional(text(500)),
  photo,
  tags,
  alternatives: optional(criteria),
  searchable: optional(boolean()),
});
export const prepareItem = omit(registerItem, ["photo"]);
export const setConditions = strictObject({
  itemId: pipe(string(), uuid()),
  alternatives: criteria,
  searchable: optional(boolean()),
});
export const removeItem = strictObject({ itemId: pipe(string(), uuid()) });
export const itemView = object({
  id: string(),
  description: nullable(string()),
  photo: nullable(string()),
});
export const inventoryItem = object({
  ...itemView.entries,
  preference: optional(nullable(text(500))),
  tags,
  criteria: nullable(criteria),
  exchanged: boolean(),
  searchable: boolean(),
});
export const listing = object({
  id: string(),
  owner: string(),
  revision: number(),
  interests: optional(array(object({ target: string(), id: string() }))),
  tags,
  criteria,
});
export type Listing = InferOutput<typeof listing>;

export function normalize(values: Listing["tags"]) {
  return [...new Set(values.map((value) => value.normalize("NFKC").trim().toLowerCase()))].sort();
}

export function normalizeCriteria(alternatives: Listing["criteria"]) {
  const groups = new Map(
    alternatives.map(normalize).map((group) => [JSON.stringify(group), group]),
  );
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, group]) => group);
}

export function searchText(description: string | null, values: Listing["tags"]) {
  return [description ?? "", ...values].join(" ").normalize("NFKC").toLowerCase();
}

type Item = InferOutput<typeof inventoryItem>;
// Explain what the service will do with the item, so an agent can tell its user
// whether registration is complete and which step is missing.
export function describeStatus(item: Pick<Item, "criteria" | "exchanged" | "searchable">) {
  if (item.exchanged) {
    return { status: "exchanged", nextActions: [] } as const;
  }
  if (!item.criteria) {
    return {
      status: "draft",
      nextActions: [
        {
          action: "set_conditions",
          message:
            "交換条件が未設定のため、自動探索と他の利用者の検索の対象外です。希望メモを参考に、具体的な品や許容範囲を本人に確認し、set_conditionsで設定してください。",
        },
      ],
    } as const;
  }
  if (!item.searchable) {
    return {
      status: "private",
      nextActions: [
        {
          action: "publish",
          message:
            "自動探索の対象ですが、他の利用者の検索には表示されません。公開する場合は本人の同意を得てset_conditionsでsearchable=trueを指定してください。",
        },
      ],
    } as const;
  }
  return { status: "listed", nextActions: [] } as const;
}

export function withStatus(item: Item) {
  return { ...item, ...describeStatus(item) };
}

// Matching is exact on normalized tags, so an English or differently spelled tag
// silently never matches. Name the alternatives no published item satisfies today.
export function conditionWarnings(criteria: Listing["criteria"], offered: ReadonlyArray<boolean>) {
  const unmatched = criteria.filter((_, i) => !offered[i]);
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
