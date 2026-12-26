import type { Database } from "./client.ts";
import { array, nullable, object, parse, string } from "valibot";

import { eq, and, sql, isNotNull } from "drizzle-orm";
import { items } from "./schema.ts";
import {
  inventoryItem,
  itemView,
  maxActiveItems,
  searchText,
  tags,
} from "../../../modules/item/domain.ts";
import type { ItemRepository } from "../../../modules/item/ports.ts";
import type { OwnerId } from "../../../modules/shared/domain.ts";

export function status(row: { exchanged: boolean; criteria: unknown; searchable: boolean }) {
  if (row.exchanged) {
    return "exchanged";
  }
  if (row.criteria === null) {
    return "draft";
  }
  return row.searchable ? "listed" : "private";
}
export const published = (item: string) =>
  `${item}.exchanged=0 AND ${item}.criteria IS NOT NULL AND ${item}.search_text IS NOT NULL`;

export function d1Items(db: Database): ItemRepository {
  return {
    async add(item, gate) {
      const insert = db.$client
        .prepare(`INSERT INTO items(id,owner,title,description,preference,photo,video,tags,criteria,search_text,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM items WHERE owner=? AND exchanged=0)<?
      ${gate ? "AND EXISTS (SELECT 1 FROM item_captures c JOIN pending_videos v ON v.capture=c.digest WHERE c.digest=? AND c.owner=? AND c.expires_at>? AND v.approval=? AND v.id=?)" : ""}`)
        .bind(
          item.id,
          item.owner,
          item.title,
          item.description,
          item.preference,
          item.photo,
          item.video,
          JSON.stringify(item.tags),
          item.status === "draft" ? null : JSON.stringify(item.criteria),
          item.status === "listed" ? searchText(item.description, item.tags, item.title) : null,
          item.createdAt,
          item.owner,
          maxActiveItems,
          ...(gate ? [gate.capture, item.owner, item.createdAt, gate.approval, item.id] : []),
        );
      if (!gate) {
        return (await insert.run()).meta.changes === 1 ? "added" : "limit_reached";
      }
      const [result] = await db.$client.batch([
        insert,
        db.$client
          .prepare("DELETE FROM item_captures WHERE digest=? AND changes()=1")
          .bind(gate.capture),
        db.$client
          .prepare("DELETE FROM pending_videos WHERE capture=? AND changes()=1")
          .bind(gate.capture),
      ]);
      if (result?.meta.changes === 1) {
        return "added";
      }
      const held = await db.$client
        .prepare("SELECT count(*) AS held FROM items WHERE owner=? AND exchanged=0")
        .bind(item.owner)
        .first<number>("held");
      return (held ?? 0) >= maxActiveItems ? "limit_reached" : "gate_closed";
    },
    async inventory(owner) {
      const rows = await db
        .select({
          id: items.id,
          title: items.title,
          description: items.description,
          preference: items.preference,
          photo: items.photo,
          video: items.video,
          tags: items.tags,
          criteria: items.criteria,
          exchanged: items.exchanged,
          searchable: sql<boolean>`${items.searchText} IS NOT NULL`.mapWith(Boolean),
        })
        .from(items)
        .where(eq(items.owner, owner))
        .orderBy(items.createdAt, items.id)
        .all();
      return parse(
        array(inventoryItem),
        rows.map(({ exchanged, searchable, ...row }) => ({
          ...row,
          status: status({ exchanged, searchable, criteria: row.criteria }),
        })),
      );
    },
    async setCriteriaAndCancelProposals(owner, id, criteria, searchable) {
      const current = await db
        .select({
          title: items.title,
          description: items.description,
          tags: items.tags,
        })
        .from(items)
        .where(and(eq(items.id, id), eq(items.owner, owner), eq(items.exchanged, false)))
        .get();
      if (!current) {
        return false;
      }
      const text = searchText(current.description, parse(tags, current.tags), current.title);
      const encoded = JSON.stringify(criteria);
      const [updated] = await db.$client.batch([
        db.$client
          .prepare(`UPDATE items SET search_text=CASE
          WHEN ?=0 THEN NULL WHEN ?=1 OR criteria IS NULL THEN ? ELSE search_text END
          WHERE id=? AND owner=? AND exchanged=0`)
          .bind(searchable ?? null, searchable ?? null, text, id, owner),
        db.$client
          .prepare(`UPDATE items SET criteria=?,revision=revision+1
          WHERE id=? AND owner=? AND exchanged=0 AND criteria IS NOT ?`)
          .bind(encoded, id, owner, encoded),
        db.$client
          .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending'
          AND changes()=1 AND id IN (SELECT proposal FROM participants WHERE give=? AND owner=?)`)
          .bind(id, owner),
        db.$client
          .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending'
          AND id IN (SELECT proposal FROM participants WHERE receive=? AND interest_id IS NOT NULL)
          AND EXISTS (SELECT 1 FROM items WHERE id=? AND owner=? AND search_text IS NULL)`)
          .bind(id, id, owner),
        db.$client
          .prepare(`DELETE FROM interests WHERE target=? AND EXISTS
          (SELECT 1 FROM items WHERE id=? AND owner=? AND search_text IS NULL)`)
          .bind(id, id, owner),
      ]);
      return updated?.meta.changes === 1;
    },
    async offeredByOthers(owner, criteria) {
      const { results } = await db.$client
        .prepare(`SELECT EXISTS (SELECT 1 FROM items i
          WHERE i.owner<>? AND ${published("i")}
          AND NOT EXISTS (SELECT 1 FROM json_each(g.value) t
            WHERE t.value NOT IN (SELECT value FROM json_each(i.tags)))) AS found
          FROM json_each(?) g ORDER BY g.key`)
        .bind(owner, JSON.stringify(criteria))
        .all<{ found: number }>();
      return results.map((row) => row.found === 1);
    },
    async removeWithProposals(owner, id) {
      const current = await db.$client
        .prepare(`SELECT photo,video,(SELECT json_group_array(DISTINCT proposal) FROM participants
          WHERE give=items.id OR receive=items.id) AS proposals
          FROM items WHERE id=? AND owner=? AND exchanged=0`)
        .bind(id, owner)
        .first<{ photo: string | null; video: string | null; proposals: string }>();
      if (!current) {
        return null;
      }
      const owned = "EXISTS (SELECT 1 FROM items WHERE id=? AND owner=? AND exchanged=0)";
      const batch = await db.$client
        .batch([
          db.$client
            .prepare(
              `DELETE FROM participants WHERE proposal IN (SELECT value FROM json_each(?)) AND ${owned}`,
            )
            .bind(current.proposals, id, owner),
          db.$client
            .prepare(
              `DELETE FROM proposals WHERE id IN (SELECT value FROM json_each(?)) AND ${owned}`,
            )
            .bind(current.proposals, id, owner),
          db.$client
            .prepare(`DELETE FROM interests WHERE (give=? OR target=?) AND ${owned}`)
            .bind(id, id, id, owner),
          db.$client.prepare(`DELETE FROM passes WHERE target=? AND ${owned}`).bind(id, id, owner),
          db.$client
            .prepare("DELETE FROM items WHERE id=? AND owner=? AND exchanged=0")
            .bind(id, owner),
        ])
        .catch((error: unknown) => {
          console.error("Item removal failed", error);
          return null;
        });
      if (!batch) {
        return "not_removed";
      }
      return batch.at(-1)?.meta.changes === 1
        ? { photo: current.photo, video: current.video }
        : null;
    },
  };
}

export async function browseItems(db: Database, query: string, offset: number, limit: number) {
  const rows = await db
    .select({
      id: items.id,
      title: items.title,
      description: items.description,
      photo: items.photo,
      video: items.video,
      tags: items.tags,
    })
    .from(items)
    .where(
      and(
        eq(items.exchanged, false),
        isNotNull(items.criteria),
        isNotNull(items.searchText),
        query
          ? sql`instr(${items.searchText}, ${query.normalize("NFKC").toLowerCase()}) > 0`
          : undefined,
      ),
    )
    .orderBy(items.id)
    .limit(limit + 1)
    .offset(offset)
    .all();
  return parse(array(object({ ...itemView.entries, tags })), rows);
}

export async function viewableMedia(db: Database, owner: OwnerId, id: string, path: string) {
  const row = await db.$client
    .prepare(`SELECT i.photo FROM items i WHERE i.id=? AND (i.video=? OR i.photo=?) AND
    (i.owner=? OR (${published("i")})
    OR EXISTS (SELECT 1 FROM participants t JOIN proposals p ON p.id=t.proposal
      WHERE t.owner=? AND t.receive=i.id AND p.status IN ('pending','accepted'))) LIMIT 1`)
    .bind(id, path, path, owner, owner)
    .first();
  return parse(nullable(object({ photo: nullable(string()) })), row);
}
