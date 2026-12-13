import {
  array,
  integer,
  maxLength,
  maxValue,
  minLength,
  minValue,
  number,
  object,
  pipe,
} from "valibot";
import type { InferOutput } from "valibot";
import { itemId } from "../item/domain.ts";
import type { ItemId, Listing, Tags } from "../item/domain.ts";

export const maxPendingPerItem = 3;
export const maxSize = 5;
export const position = object({
  size: pipe(number(), integer(), minValue(2), maxValue(maxSize)),
  path: pipe(array(itemId), minLength(1), maxLength(maxSize)),
});
export type Position = InferOutput<typeof position>;
export type Cycle = ReturnType<typeof describeCycle>;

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

type Step = { position: Position; cycle: Cycle | null };

// Enumerate by size, then by item IDs. Each attempted extension is a step,
// including dead ends. Resume by key so removed listings cannot shift offsets.
export function* searchSteps(
  items: ReadonlyArray<Listing>,
  after: Position | null,
  available: (id: ItemId) => boolean,
) {
  const sorted = items
    .filter((item) => available(item.id))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  function* visit(
    size: number,
    path: Array<Listing>,
    resume: ReadonlyArray<ItemId>,
  ): Generator<Step> {
    const first = path[0];
    const last = path.at(-1);
    const boundary = resume[0];
    for (const next of sorted) {
      if (boundary && next.id < boundary) {
        continue;
      }
      if (path.some((item) => !available(item.id))) {
        break;
      }
      const continuing = next.id === boundary;
      const candidate = [...path, next];
      const valid =
        available(next.id) &&
        (!first || next.id > first.id) &&
        !path.some((item) => item.owner === next.owner) &&
        (!last || match(last, next));
      if (!continuing) {
        const complete = valid && candidate.length === size && first && match(next, first);
        yield {
          position: { size, path: candidate.map((item) => item.id) },
          cycle: complete ? describeCycle(candidate) : null,
        };
      }
      if (valid && candidate.length < size) {
        yield* visit(size, candidate, continuing ? resume.slice(1) : []);
      }
    }
  }
  for (let size = after?.size ?? 2; size <= Math.min(maxSize, sorted.length); size++) {
    yield* visit(size, [], size === after?.size ? after.path : []);
  }
}

function describeCycle(cycle: Array<Listing>) {
  return cycle.map((item, i) => {
    const receive = cycle[(i + 1) % cycle.length];
    if (!receive) {
      throw new Error("Missing exchange item");
    }
    const matched = match(item, receive);
    if (!matched) {
      throw new Error("Missing matching condition");
    }
    return {
      owner: item.owner,
      give: item.id,
      revision: item.revision,
      receive: receive.id,
      matched,
    };
  });
}

export type MatchingReport = {
  checkedAt: number;
  searching: number;
  drafts: number;
  unanswered: number;
  waiting: number;
  exchanged: number;
};
