import type { Database } from "./client.ts";
import { and, eq, isNotNull, ne, or, sql } from "drizzle-orm";
import { array, object, parse } from "valibot";

import { interestsOf } from "./discovery.ts";
import { items } from "./schema.ts";
import { proposalId } from "../../../modules/exchange/domain.ts";
import { listing } from "../../../modules/item/domain.ts";
import type { Listing } from "../../../modules/item/domain.ts";
import type { MatchingRepository } from "../../../modules/matching/ports.ts";

const wantedBy = ({ criteria, interests = [] }: Listing) =>
  or(
    sql`${items.id} IN (SELECT value FROM json_each(${JSON.stringify(interests.map(({ target }) => target))}))`,
    sql`EXISTS (SELECT 1 FROM json_each(${JSON.stringify(criteria)}) tag_group
      WHERE NOT EXISTS (SELECT 1 FROM json_each(tag_group.value) wanted
        WHERE wanted.value NOT IN (SELECT value FROM json_each(${items.tags}))))`,
  );

export function d1Matching(db: Database): MatchingRepository {
  const listings = (...conditions: Parameters<typeof and>) =>
    db
      .select({
        id: items.id,
        owner: items.owner,
        tags: items.tags,
        criteria: items.criteria,
        revision: items.revision,
        interests: sql<string>`${sql.raw(interestsOf("items"))}`.mapWith(JSON.parse),
      })
      .from(items)
      .where(and(eq(items.exchanged, false), isNotNull(items.criteria), ...conditions));
  return {
    async around(itemId, targetId) {
      const [item] = parse(array(listing), await listings(eq(items.id, itemId)));
      if (!item) {
        return null;
      }
      const others = await listings(
        ne(items.owner, item.owner),
        wantedBy(item),
        targetId && eq(items.id, targetId),
      );
      return { item, others: parse(array(listing), others) };
    },
    async proposeStillValid(pairs, createdAt) {
      const data = JSON.stringify(
        pairs.map(({ id, members }) => ({
          id,
          members: members.map(({ matched, ...member }) => ({
            ...member,
            interestId: matched.kind === "interest" ? matched.interestId : null,
            tags: matched.kind === "criteria" ? JSON.stringify(matched.tags) : null,
          })),
        })),
      );
      const [, , open] = await db.$client.batch<{ id: string }>([
        db.$client
          .prepare(`INSERT INTO proposals(id,created_at)
          SELECT pair.value->>'id',? FROM json_each(?) pair
          WHERE (SELECT count(*) FROM json_each(pair.value,'$.members') m JOIN items
            ON items.id=m.value->>'give' AND items.revision=m.value->>'revision'
            AND items.exchanged=0
            AND (m.value->>'interestId' IS NULL OR EXISTS (
              SELECT 1 FROM interests f WHERE f.give=items.id AND f.target=m.value->>'receive' AND f.id=m.value->>'interestId')))
            =json_array_length(pair.value,'$.members')
          ON CONFLICT(id) DO NOTHING`)
          .bind(createdAt, data),
        db.$client
          .prepare(`INSERT INTO participants(proposal,owner,give,receive,reason,matched_tags,interest_id)
          SELECT p.id,m.value->>'owner',m.value->>'give',m.value->>'receive','',m.value->>'tags',m.value->>'interestId'
          FROM json_each(?) pair JOIN proposals p ON p.id=pair.value->>'id'
          JOIN json_each(pair.value,'$.members') m
          WHERE NOT EXISTS (SELECT 1 FROM participants t WHERE t.proposal=p.id)`)
          .bind(data),
        db.$client
          .prepare(`SELECT id FROM proposals WHERE status='pending'
          AND id IN (SELECT value->>'id' FROM json_each(?))`)
          .bind(data),
      ]);
      return parse(array(object({ id: proposalId })), open?.results).map(({ id }) => id);
    },
  };
}
