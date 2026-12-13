import { array, parse } from "valibot";
import { interest, resultItem } from "../../../modules/discovery/domain.ts";
import type { DiscoveryRepository } from "../../../modules/discovery/ports.ts";
import type { Database } from "./client.ts";

export function d1Discovery(db: Database): DiscoveryRepository {
  const client = db.$client;
  return {
    async search(owner, { terms, tags, limit, offset }) {
      const { results } = await client
        .prepare(`SELECT id,description,tags FROM (
       SELECT id,description,tags,
         (SELECT count(*) FROM json_each(?) term WHERE instr(i.search_text,term.value)>0) AS score
       FROM items i
       WHERE i.owner IS NOT ? AND i.exchanged=0 AND i.criteria IS NOT NULL AND i.search_text IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM json_each(?) wanted WHERE wanted.value NOT IN (SELECT value FROM json_each(i.tags)))
     ) WHERE score>0 OR ?=0 ORDER BY score DESC,id LIMIT ? OFFSET ?`)
        .bind(JSON.stringify(terms), owner, JSON.stringify(tags), terms.length, limit + 1, offset)
        .all<{ tags: string }>();
      return parse(
        array(resultItem),
        results.map((row) => ({ ...row, tags: JSON.parse(row.tags) as unknown })),
      );
    },
    async register(owner, { itemId, targetId }, id) {
      const result = await client
        .prepare(`INSERT INTO interests(id,give,target)
       SELECT ?,g.id,t.id FROM items g JOIN items t ON t.id=?
       WHERE g.id=? AND g.owner=? AND t.owner<>g.owner AND t.search_text IS NOT NULL
       AND g.exchanged=0 AND t.exchanged=0 AND g.criteria IS NOT NULL AND t.criteria IS NOT NULL
       ON CONFLICT(give,target) DO UPDATE SET id=interests.id`)
        .bind(id, targetId, itemId, owner)
        .run();
      return result.meta.changes === 1;
    },
    async remove(owner, { itemId, targetId }) {
      const [, removed] = await client.batch([
        client
          .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending'
         AND id IN (SELECT proposal FROM participants WHERE owner=? AND give=? AND receive=? AND interest_id IS NOT NULL)`)
          .bind(owner, itemId, targetId),
        client
          .prepare(
            "DELETE FROM interests WHERE give=? AND target=? AND EXISTS (SELECT 1 FROM items WHERE id=? AND owner=?)",
          )
          .bind(itemId, targetId, itemId, owner),
      ]);
      return removed?.meta.changes === 1;
    },
    async interests(owner) {
      const { results } = await client
        .prepare(`SELECT g.id itemId,t.id targetId,t.description,t.tags
       FROM interests f JOIN items g ON g.id=f.give JOIN items t ON t.id=f.target
       WHERE g.owner=? AND g.exchanged=0 AND t.exchanged=0 AND t.search_text IS NOT NULL ORDER BY g.id,t.id`)
        .bind(owner)
        .all<{ tags: string }>();
      return parse(
        array(interest),
        results.map((row) => ({ ...row, tags: JSON.parse(row.tags) as unknown })),
      );
    },
  };
}
