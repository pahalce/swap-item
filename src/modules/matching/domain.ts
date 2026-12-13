import type { Listing } from "../item/domain.ts";
export type Cycle = ReturnType<typeof describeCycle>;

function match(want: Listing, offer: Listing) {
  return want.criteria.find((group) => group.every((tag) => offer.tags.includes(tag)));
}

// Each edge points from the giver to the item they want to receive.
// Start at the smallest ID to avoid emitting rotations of the same cycle.
export function* cycles(listings: Array<Listing>) {
  const edges = new Map(
    listings.map((item) => [
      item,
      listings.filter((other) => item.owner !== other.owner && match(item, other)),
    ]),
  );
  function* visit(first: Listing, path: Array<Listing>): Generator<Cycle> {
    const last = path.at(-1) ?? first;
    for (const next of edges.get(last) ?? []) {
      if (next === first) {
        yield describeCycle(path);
      } else if (
        next.id > first.id &&
        path.length < 5 &&
        !path.some((item) => item.owner === next.owner)
      ) {
        yield* visit(first, [...path, next]);
      }
    }
  }
  for (const first of listings) {
    yield* visit(first, [first]);
  }
}

function describeCycle(cycle: Array<Listing>) {
  return cycle.map((item, i) => {
    const receive = cycle[(i + 1) % cycle.length];
    if (!receive) {
      throw new Error("Missing exchange item");
    }
    const group = match(item, receive);
    if (!group) {
      throw new Error("Missing matching condition");
    }
    return {
      owner: item.owner,
      give: item.id,
      revision: item.revision,
      receive: receive.id,
      reason: `希望条件「${group.join("・")}」を受け取る品がすべて満たしています。`,
    };
  });
}
