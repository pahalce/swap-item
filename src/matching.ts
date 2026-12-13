import { drizzle } from "drizzle-orm/d1";
import { and, eq, isNotNull } from "drizzle-orm";
import { items } from "./db/schema.ts";

type Listing = Pick<typeof items.$inferSelect, "id" | "owner" | "criteria" | "tags" | "revision">;

function match(want: Listing, offer: Listing) {
  return want.criteria?.find((group) => group.every((tag) => offer.tags.includes(tag)));
}

// Each edge points from the giver to the item they want to receive.
// Start at the smallest ID to avoid emitting rotations of the same cycle.
function* cycles(listings: Array<Listing>) {
  const edges = new Map(
    listings.map((item) => [
      item,
      listings.filter((other) => item.owner !== other.owner && match(item, other)),
    ]),
  );
  function* visit(first: Listing, path: Array<Listing>): Generator<Array<Listing>> {
    const last = path.at(-1) ?? first;
    for (const next of edges.get(last) ?? []) {
      if (next === first) {
        yield path;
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

export async function findExchanges(db: D1Database) {
  const listings = await drizzle(db)
    .select({
      id: items.id,
      owner: items.owner,
      tags: items.tags,
      criteria: items.criteria,
      revision: items.revision,
    })
    .from(items)
    .where(and(eq(items.exchanged, false), isNotNull(items.criteria)))
    .orderBy(items.id);
  const { results: existing } = await db.prepare("SELECT id FROM proposals").all<{ id: string }>();
  const known = new Set(existing.map((row) => row.id));
  let added = 0;
  for (const cycle of cycles(listings)) {
    const signature = cycle.map((item) => item.id + "." + item.revision).join("_");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(signature));
    const id = new Uint8Array(digest).toHex();
    if (known.has(id)) {
      continue;
    }
    const members = cycle.map((item, i) => {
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
    const data = JSON.stringify(members);
    // Recheck every revision inside the write transaction. A concurrent edit or
    // completed exchange must never leave a stale, actionable proposal.
    await db.batch([
      db
        .prepare(`INSERT INTO proposals(id,created_at)
        SELECT ?,? WHERE (SELECT count(*) FROM json_each(?) m JOIN items i
          ON i.id=m.value->>'give' AND i.revision=m.value->>'revision' AND i.exchanged=0)=?
        ON CONFLICT(id) DO NOTHING`)
        .bind(id, Date.now(), data, members.length),
      db
        .prepare(`INSERT INTO participants(proposal,owner,give,receive,reason)
        SELECT ?,value->>'owner',value->>'give',value->>'receive',value->>'reason'
        FROM json_each(?) WHERE changes()=1`)
        .bind(id, data),
    ]);
    if (++added >= 30) {
      break;
    }
  }
}
