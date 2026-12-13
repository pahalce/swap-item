import { drizzle } from "drizzle-orm/d1";
import { and, eq, isNotNull } from "drizzle-orm";
import { items } from "./schema.ts";

import { array, parse } from "valibot";

import { listing } from "../../../modules/item/domain.ts";
import type { MatchingRepository } from "../../../modules/matching/ports.ts";

export function d1Matching(db: D1Database): MatchingRepository {
  return {
    async listings() {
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
      return parse(array(listing), listings);
    },
    async knownIds() {
      const { results } = await db.prepare("SELECT id FROM proposals").all<{ id: string }>();
      return new Set(results.map((row) => row.id));
    },
    async propose(id, createdAt, members) {
      const data = JSON.stringify(members);
      // Recheck every revision inside the write transaction. A concurrent edit or
      // completed exchange must never leave a stale, actionable proposal.
      await db.batch([
        db
          .prepare(`INSERT INTO proposals(id,created_at)
        SELECT ?,? WHERE (SELECT count(*) FROM json_each(?) m JOIN items i
          ON i.id=m.value->>'give' AND i.revision=m.value->>'revision' AND i.exchanged=0)=?
        ON CONFLICT(id) DO NOTHING`)
          .bind(id, createdAt, data, members.length),
        db
          .prepare(`INSERT INTO participants(proposal,owner,give,receive,reason)
        SELECT ?,value->>'owner',value->>'give',value->>'receive',value->>'reason'
        FROM json_each(?) WHERE changes()=1`)
          .bind(id, data),
      ]);
    },
  };
}
