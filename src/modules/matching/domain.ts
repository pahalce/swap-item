import type { ProposalId } from "../exchange/domain.ts";
import type { ItemId, Listing, Tags } from "../item/domain.ts";

// Why `offer` satisfies `want`: one alternative whose tags it all has, or the
// owner picked this very item. Tag conditions win when both apply.
export function match(
  want: { criteria: ReadonlyArray<Tags>; interests?: Listing["interests"] },
  offer: Pick<Listing, "id" | "tags">,
) {
  const group = want.criteria.find((group) => group.every((tag) => offer.tags.includes(tag)));
  if (group) {
    return { kind: "criteria", tags: group } as const;
  }
  const selected = want.interests?.find((entry) => entry.target === offer.id);
  return selected ? ({ kind: "interest", interestId: selected.id } as const) : null;
}

function member(item: Listing, receive: Listing) {
  const matched = match(item, receive);
  return (
    matched && {
      owner: item.owner,
      give: item.id,
      revision: item.revision,
      receive: receive.id,
      matched,
    }
  );
}
type Member = NonNullable<ReturnType<typeof member>>;
export type Pair = readonly [Member, Member];

export function pairsOf(item: Listing, others: ReadonlyArray<Listing>): Array<Pair> {
  return others.flatMap((other) => {
    const mine = member(item, other);
    const theirs = member(other, item);
    if (!mine || !theirs || item.owner === other.owner) {
      return [];
    }
    return [item.id < other.id ? ([mine, theirs] as const) : ([theirs, mine] as const)];
  });
}

export function signatureOf(pair: Pair) {
  return pair
    .map(({ give, revision, matched }) =>
      [give, revision, ...(matched.kind === "interest" ? [matched.interestId] : [])].join("."),
    )
    .join("_");
}

export type Propose = (itemId: ItemId, targetId?: ItemId) => Promise<ReadonlyArray<ProposalId>>;

export type MatchingReport = {
  checkedAt: number;
  searching: number;
  drafts: number;
  unanswered: number;
  waiting: number;
  exchanged: number;
};
