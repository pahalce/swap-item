import { array, nullable, parse } from "valibot";
import {
  card,
  interestInput,
  interest,
  liked,
  pair,
  resultItem,
  viewpoint,
} from "../../../modules/discovery/domain.ts";
import { proposalId } from "../../../modules/exchange/domain.ts";
import type { ItemId } from "../../../modules/item/domain.ts";
import type { OwnerId } from "../../../modules/shared/domain.ts";
import type { InterestInput } from "../../../modules/discovery/domain.ts";
import type { DiscoveryRepository } from "../../../modules/discovery/ports.ts";
import type { Database } from "./client.ts";
import { published } from "./items.ts";
import { unansweredBy } from "./proposals.ts";

const wantsMine = "EXISTS (SELECT 1 FROM interests w WHERE w.give=i.id AND w.target=?1)";
const openMatchOf = (give: string, receive: string) =>
  `(SELECT json_object('proposalId',p.id,'answered',m.decision IS NOT NULL)
    FROM participants m JOIN proposals p ON p.id=m.proposal
    WHERE m.give=${give} AND m.receive=${receive} AND p.status='pending' LIMIT 1)`;
export const declined = (give: string, receive: string) =>
  `EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
    WHERE m.give=${give} AND m.receive=${receive} AND p.status='declined')`;
const dealable = (give: string, owner: string) => `i.owner<>${owner} AND ${published("i")}
       AND NOT EXISTS (SELECT 1 FROM interests WHERE give=${give} AND target=i.id)
       AND NOT ${declined(give, "i.id")}`;
export const undecided = (give: string, owner: string) => `${dealable(give, owner)}
       AND NOT EXISTS (SELECT 1 FROM passes WHERE owner=${owner} AND target=i.id)`;
const withTags = (row: { tags: string }) => ({ ...row, tags: JSON.parse(row.tags) as unknown });
const openMatchId = (id: unknown) => parse(nullable(proposalId), id ?? null);

export function d1Discovery(db: Database): DiscoveryRepository {
  const client = db.$client;
  const withdrawLike = (owner: OwnerId, { itemId, targetId }: InterestInput) => [
    client
      .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending'
         AND id IN (SELECT proposal FROM participants WHERE owner=? AND give=? AND receive=?)
         AND NOT EXISTS (SELECT 1 FROM participants WHERE proposal=proposals.id AND decision IS NOT NULL)`)
      .bind(owner, itemId, targetId),
    client
      .prepare(`DELETE FROM interests WHERE give=? AND target=?
         AND EXISTS (SELECT 1 FROM items WHERE id=? AND owner=?)
         AND NOT EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
           WHERE m.give=interests.give AND m.receive=interests.target AND p.status='pending')`)
      .bind(itemId, targetId, itemId, owner),
  ];
  const selectOpenMatch = (owner: OwnerId, { itemId, targetId }: InterestInput) =>
    client
      .prepare(`SELECT p.id FROM participants m JOIN proposals p ON p.id=m.proposal
       WHERE m.owner=? AND m.give=? AND m.receive=? AND p.status='pending' LIMIT 1`)
      .bind(owner, itemId, targetId);
  const upsertPass = (owner: OwnerId, targetId: ItemId, now: number) =>
    client
      .prepare(`INSERT INTO passes(owner,target,created_at)
       SELECT ?,i.id,? FROM items i WHERE i.id=? AND i.owner<>? AND ${published("i")}
       ON CONFLICT(owner,target) DO UPDATE SET created_at=excluded.created_at`)
      .bind(owner, now, targetId, owner);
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
    async isOffered(owner, itemId) {
      const row = await client
        .prepare(`SELECT 1 FROM items i WHERE i.id=? AND i.owner=? AND ${published("i")}`)
        .bind(itemId, owner)
        .first();
      return row !== null;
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
       AND ${published("g")} AND ${published("t")}
       ON CONFLICT(give,target) DO UPDATE SET id=interests.id`)
        .bind(id, targetId, itemId, owner)
        .run();
      return result.meta.changes === 1;
    },
    async remove(owner, pair) {
      const [, removed] = await client.batch(withdrawLike(owner, pair));
      return removed?.meta.changes === 1;
    },
    async openMatch(owner, pair) {
      return openMatchId(await selectOpenMatch(owner, pair).first("id"));
    },
    async passWithdrawingLike(owner, pair, now) {
      const [, , passed, open] = await client.batch<{ id: unknown }>([
        ...withdrawLike(owner, pair),
        upsertPass(owner, pair.targetId, now),
        selectOpenMatch(owner, pair),
      ]);
      return { passed: passed?.meta.changes === 1, openMatch: openMatchId(open?.results[0]?.id) };
    },
    async undecidedWithOneExtra(owner, itemId, limit) {
      const { results } = await client
        .prepare(`SELECT i.id,i.title,i.description,i.photo,i.video,i.tags,
       ${wantsMine} wantsYours FROM items i WHERE ${undecided("?1", "?2")}
       ORDER BY wantsYours DESC,i.created_at DESC,i.id DESC LIMIT ?3`)
        .bind(itemId, owner, limit + 1)
        .all<{ tags: string }>();
      return parse(array(card), results.map(withTags));
    },
    async wantingMineWithOneExtra(owner, itemId, { limit, exclude }) {
      const { results } = await client
        .prepare(`SELECT i.id,i.title,i.description,i.tags FROM items i WHERE ${undecided("?1", "?2")}
       AND ${wantsMine} AND i.id NOT IN (SELECT value FROM json_each(?3))
       ORDER BY i.created_at DESC,i.id DESC LIMIT ?4`)
        .bind(itemId, owner, JSON.stringify(exclude), limit + 1)
        .all<{ tags: string }>();
      return parse(array(resultItem), results.map(withTags));
    },
    async liked(owner, itemId) {
      const { results } = await client
        .prepare(`SELECT i.id,i.title,i.description,i.photo,i.video,
         ${openMatchOf("f.give", "f.target")} "match",
         (${declined("f.give", "f.target")}
          OR EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
          WHERE m.give=f.give AND m.receive=f.target
          AND p.status='cancelled' AND m.interest_id=f.id)) ended
       FROM interests f
       JOIN items g ON g.id=f.give JOIN items i ON i.id=f.target
       WHERE g.id=? AND g.owner=? AND g.exchanged=0 AND ${published("i")}
       ORDER BY f.rowid DESC`)
        .bind(itemId, owner)
        .all();
      return parse(array(liked), results);
    },
    async unansweredPairs(owner) {
      const { results } = await client
        .prepare(`SELECT m.give itemId,m.receive targetId FROM ${unansweredBy("?")}`)
        .bind(owner)
        .all();
      return parse(array(interestInput), results);
    },
    async viewpointOn(owner, targetId) {
      const row = await client
        .prepare(`SELECT EXISTS (SELECT 1 FROM items WHERE id=? AND owner=?) mine,
       (SELECT p.id FROM participants m JOIN proposals p ON p.id=m.proposal
        WHERE m.owner=? AND m.receive=? AND p.status='accepted') exchange,
       EXISTS (SELECT 1 FROM items i
        WHERE i.owner=? AND i.exchanged=0 AND NOT (${published("i")})) unpublished`)
        .bind(targetId, owner, owner, targetId, owner)
        .first();
      return parse(viewpoint, row);
    },
    async offeredPairs(owner, targetId) {
      const { results } = await client
        .prepare(`SELECT g.id,g.title,g.description,g.photo,g.video,
       ${openMatchOf("g.id", "t.id")} "match", ${declined("g.id", "t.id")} declined,
       EXISTS (SELECT 1 FROM interests WHERE give=g.id AND target=t.id) liked,
       EXISTS (SELECT 1 FROM interests WHERE give=t.id AND target=g.id) wantsYours
       FROM items g JOIN items t ON t.id=?
       WHERE g.owner=? AND ${published("g")} ORDER BY g.created_at,g.id`)
        .bind(targetId, owner)
        .all();
      return parse(array(pair), results);
    },
    async hasPassed(owner, itemId) {
      const row = await client
        .prepare(`SELECT 1 FROM passes p JOIN items i ON i.id=p.target
       WHERE p.owner=?2 AND ${dealable("?1", "?2")} LIMIT 1`)
        .bind(itemId, owner)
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
       WHERE g.owner=? AND g.exchanged=0 AND ${published("t")} ORDER BY g.id,t.id`)
        .bind(owner)
        .all<{ tags: string }>();
      return parse(array(interest), results.map(withTags));
    },
  };
}
