import { array, nullable, parse } from "valibot";
import {
  candidate,
  card,
  interest,
  liked,
  mine,
  resultItem,
} from "../../../modules/discovery/domain.ts";
import { proposalId } from "../../../modules/exchange/domain.ts";
import type { DiscoveryRepository } from "../../../modules/discovery/ports.ts";
import type { Database } from "./client.ts";
import { published, status } from "./items.ts";

export const interestsOf = (item: string) =>
  `(SELECT json_group_array(json_object('target',f.target,'id',f.id)) FROM interests f WHERE f.give=${item}.id)`;
type Row = { tags: string; criteria: string | null; interests: string; searchable: number };
const decode = ({ searchable, criteria, ...row }: Row) => ({
  ...row,
  status: status({ exchanged: false, criteria, searchable: searchable === 1 }),
  criteria: criteria === null ? null : (JSON.parse(criteria) as unknown),
  tags: JSON.parse(row.tags) as unknown,
  interests: JSON.parse(row.interests) as unknown,
});

const cardColumns = "i.id,i.title,i.description,i.photo,i.video,i.tags";
const withTags = (row: { tags: string }) => ({ ...row, tags: JSON.parse(row.tags) as unknown });

export function d1Discovery(db: Database): DiscoveryRepository {
  const client = db.$client;
  return {
    async browseWithOneExtra(owner, { sort, limit, exclude }) {
      const order = sort === "random" ? "random()" : "created_at DESC,id DESC";
      const { results } = await client
        .prepare(`SELECT id,title,description,tags FROM items
       WHERE owner<>? AND ${published("items")}
       AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY ${order} LIMIT ?`)
        .bind(owner, JSON.stringify(exclude), limit + 1)
        .all<{ tags: string }>();
      return parse(array(resultItem), results.map(withTags));
    },
    async network(owner, itemId) {
      const [mineRows, others] = await client.batch<Row>([
        client
          .prepare(`SELECT id,owner,tags,criteria,search_text IS NOT NULL searchable,${interestsOf("i")} interests
       FROM items i WHERE id=? AND owner=? AND exchanged=0`)
          .bind(itemId, owner),
        client
          .prepare(`SELECT id,owner,title,description,tags,criteria,search_text IS NOT NULL searchable,${interestsOf("i")} interests
       FROM items i WHERE exchanged=0 AND criteria IS NOT NULL AND owner<>? ORDER BY created_at DESC,id DESC`)
          .bind(owner),
      ]);
      const row = mineRows?.results[0];
      if (!row) {
        return null;
      }
      return {
        mine: parse(mine, decode(row)),
        listings: parse(array(candidate), (others?.results ?? []).map(decode)),
      };
    },
    async searchWithOneExtra(owner, { terms, tags, limit, offset }) {
      const { results } = await client
        .prepare(`SELECT id,title,description,tags FROM (
       SELECT id,title,description,tags,
         (SELECT count(*) FROM json_each(?) term WHERE instr(i.search_text,term.value)>0) AS score
       FROM items i
       WHERE i.owner<>? AND ${published("i")}
       AND NOT EXISTS (SELECT 1 FROM json_each(?) wanted WHERE wanted.value NOT IN (SELECT value FROM json_each(i.tags)))
     ) WHERE score>0 OR ?=0 ORDER BY score DESC,id LIMIT ? OFFSET ?`)
        .bind(JSON.stringify(terms), owner, JSON.stringify(tags), terms.length, limit + 1, offset)
        .all<{ tags: string }>();
      return parse(array(resultItem), results.map(withTags));
    },
    async register(owner, { itemId, targetId }, id) {
      const result = await client
        .prepare(`INSERT INTO interests(id,give,target)
       SELECT ?,g.id,t.id FROM items g JOIN items t ON t.id=?
       WHERE g.id=? AND g.owner=? AND t.owner<>g.owner
       AND g.exchanged=0 AND g.criteria IS NOT NULL AND ${published("t")}
       ON CONFLICT(give,target) DO UPDATE SET id=interests.id`)
        .bind(id, targetId, itemId, owner)
        .run();
      return result.meta.changes === 1;
    },
    async remove(owner, { itemId, targetId }) {
      const [, removed] = await client.batch([
        client
          .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending'
         AND id IN (SELECT proposal FROM participants WHERE owner=? AND give=? AND receive=? AND interest_id IS NOT NULL)
         AND NOT EXISTS (SELECT 1 FROM participants WHERE proposal=proposals.id AND decision IS NOT NULL)`)
          .bind(owner, itemId, targetId),
        client
          .prepare(`DELETE FROM interests WHERE give=? AND target=?
         AND EXISTS (SELECT 1 FROM items WHERE id=? AND owner=?)
         AND NOT EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
           WHERE m.interest_id=interests.id AND p.status='pending')`)
          .bind(itemId, targetId, itemId, owner),
      ]);
      return removed?.meta.changes === 1;
    },
    async openMatch(owner, { itemId, targetId }) {
      const id = await client
        .prepare(`SELECT p.id FROM participants m JOIN proposals p ON p.id=m.proposal
       WHERE m.owner=? AND m.give=? AND m.receive=? AND p.status='pending' LIMIT 1`)
        .bind(owner, itemId, targetId)
        .first("id");
      return parse(nullable(proposalId), id);
    },
    async undecided(owner, itemId) {
      const { results } = await client
        .prepare(`SELECT ${cardColumns} FROM items i
       WHERE i.owner<>? AND ${published("i")}
       AND NOT EXISTS (SELECT 1 FROM passes WHERE owner=? AND target=i.id)
       AND NOT EXISTS (SELECT 1 FROM interests WHERE give=? AND target=i.id)
       AND NOT EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
         WHERE m.give=? AND m.receive=i.id AND p.status='declined')
       ORDER BY i.created_at DESC,i.id DESC`)
        .bind(owner, owner, itemId, itemId)
        .all<{ tags: string }>();
      return parse(array(card), results.map(withTags));
    },
    async liked(owner, itemId) {
      const { results } = await client
        .prepare(`SELECT ${cardColumns},
         (SELECT p.id FROM participants m JOIN proposals p ON p.id=m.proposal
          WHERE m.give=f.give AND m.receive=f.target AND p.status='pending' LIMIT 1) proposalId,
         EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
          WHERE m.give=f.give AND m.receive=f.target AND p.status IN ('declined','cancelled')
          AND coalesce(m.interest_id,f.id)=f.id) ended
       FROM interests f
       JOIN items g ON g.id=f.give JOIN items i ON i.id=f.target
       WHERE g.id=? AND g.owner=? AND g.exchanged=0 AND ${published("i")}
       ORDER BY f.rowid DESC`)
        .bind(itemId, owner)
        .all<{ tags: string }>();
      return parse(array(liked), results.map(withTags));
    },
    async pass(owner, targetId, now) {
      const result = await client
        .prepare(`INSERT INTO passes(owner,target,created_at)
       SELECT ?,i.id,? FROM items i WHERE i.id=? AND i.owner<>? AND ${published("i")}
       ON CONFLICT(owner,target) DO UPDATE SET created_at=excluded.created_at`)
        .bind(owner, now, targetId, owner)
        .run();
      return result.meta.changes === 1;
    },
    async hasPassed(owner) {
      const row = await client
        .prepare(`SELECT 1 FROM passes p JOIN items i ON i.id=p.target
       WHERE p.owner=? AND ${published("i")} LIMIT 1`)
        .bind(owner)
        .first();
      return row !== null;
    },
    async forgetPasses(owner, targetId) {
      await client
        .prepare("DELETE FROM passes WHERE owner=? AND target=coalesce(?,target)")
        .bind(owner, targetId === "all" ? null : targetId)
        .run();
    },
    async interests(owner) {
      const { results } = await client
        .prepare(`SELECT g.id itemId,t.id targetId,t.title,t.description,t.tags
       FROM interests f JOIN items g ON g.id=f.give JOIN items t ON t.id=f.target
       WHERE g.owner=? AND g.exchanged=0 AND t.exchanged=0 AND t.search_text IS NOT NULL ORDER BY g.id,t.id`)
        .bind(owner)
        .all<{ tags: string }>();
      return parse(array(interest), results.map(withTags));
    },
  };
}
