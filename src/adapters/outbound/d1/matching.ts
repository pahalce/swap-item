import { drizzle } from "drizzle-orm/d1";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { array, parse, object, number } from "valibot";

import { items, searchProgress } from "./schema.ts";
import { listing } from "../../../modules/item/domain.ts";
import { maxPendingPerItem, position } from "../../../modules/matching/domain.ts";
import type { MatchingRepository } from "../../../modules/matching/ports.ts";

const pendingCount = `SELECT count(*) FROM participants t JOIN proposals p ON t.proposal=p.id
  WHERE t.give=items.id AND p.status='pending'`;

export function d1Matching(db: D1Database): MatchingRepository {
  const store = drizzle(db);
  return {
    async listings() {
      const listings = await store
        .select({
          id: items.id,
          owner: items.owner,
          tags: items.tags,
          criteria: items.criteria,
          revision: items.revision,
          pending: sql<number>`(${sql.raw(pendingCount)})`,
        })
        .from(items)
        .where(and(eq(items.exchanged, false), isNotNull(items.criteria)));
      return parse(array(object({ ...listing.entries, pending: number() })), listings);
    },
    async loadPosition() {
      const row = await store.select().from(searchProgress).where(eq(searchProgress.id, 1)).get();
      return row ? parse(position, JSON.parse(row.cursor)) : null;
    },
    async savePosition(value) {
      if (!value) {
        await store.delete(searchProgress).where(eq(searchProgress.id, 1));
        return;
      }
      const cursor = JSON.stringify(value);
      await store
        .insert(searchProgress)
        .values({ id: 1, cursor })
        .onConflictDoUpdate({ target: searchProgress.id, set: { cursor } });
    },
    async propose(id, createdAt, members) {
      const data = JSON.stringify(members);
      // Recheck every revision and pending count inside the write transaction.
      const [insert] = await db.batch([
        db
          .prepare(`INSERT INTO proposals(id,created_at)
          SELECT ?,? WHERE (SELECT count(*) FROM json_each(?) m JOIN items
            ON items.id=m.value->>'give' AND items.revision=m.value->>'revision'
            AND items.exchanged=0 AND (${pendingCount})<?)=?
          ON CONFLICT(id) DO NOTHING`)
          .bind(id, createdAt, data, maxPendingPerItem, members.length),
        db
          .prepare(`INSERT INTO participants(proposal,owner,give,receive,reason)
          SELECT ?,value->>'owner',value->>'give',value->>'receive',value->>'reason'
          FROM json_each(?) WHERE changes()=1`)
          .bind(id, data),
      ]);
      return insert?.meta.changes === 1;
    },
  };
}
