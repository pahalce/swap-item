import type { Database } from "./client.ts";
import { array, object, parse } from "valibot";

import { eq, and, sql, isNotNull } from "drizzle-orm";
import { items } from "./schema.ts";
import {
  inventoryItem,
  itemView,
  maxActiveItems,
  searchText,
  tags,
} from "../../../modules/item/domain.ts";
import type { ItemId } from "../../../modules/item/domain.ts";
import type { ItemRepository } from "../../../modules/item/ports.ts";
import type { OwnerId } from "../../../modules/shared/domain.ts";

export const published = (item: string) =>
  `${item}.exchanged=0 AND ${item}.search_text IS NOT NULL`;
export const viewableBy = (item: string, owner: string) =>
  `(${item}.owner=${owner} OR (${published(item)})
    OR EXISTS (SELECT 1 FROM participants t JOIN proposals o ON o.id=t.proposal
      WHERE t.owner=${owner} AND t.receive=${item}.id AND o.status IN ('pending','accepted')))`;

const unexchanged = (owner: OwnerId, id: ItemId) =>
  and(eq(items.id, id), eq(items.owner, owner), eq(items.exchanged, false));

export function d1Items(db: Database): ItemRepository {
  return {
    async add(item, gate) {
      const insert = db.$client
        .prepare(`INSERT INTO items(id,owner,title,description,preference,photo,video,tags,search_text,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM items WHERE owner=? AND exchanged=0)<?
      AND EXISTS (SELECT 1 FROM item_captures c JOIN pending_videos v ON v.capture=c.digest
        WHERE c.digest=? AND c.owner=? AND c.expires_at>? AND v.approval=? AND v.id=?)`)
        .bind(
          item.id,
          item.owner,
          item.title,
          item.description,
          item.preference,
          item.photo,
          item.video,
          JSON.stringify(item.tags),
          item.status === "listed" ? searchText(item.description, item.tags, item.title) : null,
          item.createdAt,
          item.owner,
          maxActiveItems,
          gate.capture,
          item.owner,
          item.createdAt,
          gate.approval,
          item.id,
        );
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
          status: exchanged ? "exchanged" : searchable ? "listed" : "private",
        })),
      );
    },
    async publish(owner, id) {
      const own = unexchanged(owner, id);
      const current = await db
        .select({ title: items.title, description: items.description, tags: items.tags })
        .from(items)
        .where(own)
        .get();
      if (!current) {
        return false;
      }
      const text = searchText(current.description, parse(tags, current.tags), current.title);
      const updated = await db.update(items).set({ searchText: text }).where(own).run();
      return updated.meta.changes === 1;
    },
    async replacePreference(owner, id, preference) {
      const updated = await db
        .update(items)
        .set({ preference })
        .where(unexchanged(owner, id))
        .run();
      return updated.meta.changes === 1;
    },
    async hideWithLikes(owner, id) {
      const hidden =
        "EXISTS (SELECT 1 FROM items WHERE id=? AND owner=? AND exchanged=0 AND search_text IS NULL)";
      const [updated] = await db.$client.batch([
        db.$client
          .prepare("UPDATE items SET search_text=NULL WHERE id=? AND owner=? AND exchanged=0")
          .bind(id, owner),
        db.$client
          .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending'
          AND id IN (SELECT proposal FROM participants WHERE give=?) AND ${hidden}`)
          .bind(id, id, owner),
        db.$client
          .prepare(`DELETE FROM interests WHERE target=? AND ${hidden}`)
          .bind(id, id, owner),
      ]);
      return updated?.meta.changes === 1;
    },
    async removeWithProposals(owner, id) {
      const current = await db.$client
        .prepare(`SELECT (SELECT json_group_array(DISTINCT proposal) FROM participants
          WHERE give=items.id OR receive=items.id) AS proposals
          FROM items WHERE id=? AND owner=? AND exchanged=0`)
        .bind(id, owner)
        .first<{ proposals: string }>();
      if (!current) {
        return "not_found";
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
            .prepare(
              `INSERT INTO pending_videos(capture,id)
              SELECT lower(hex(randomblob(32))),id FROM items WHERE id=? AND owner=? AND exchanged=0`,
            )
            .bind(id, owner),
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
      return batch.at(-1)?.meta.changes === 1 ? "removed" : "not_found";
    },
  };
}

const taggedItem = object({ ...itemView.entries, tags });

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
  return parse(array(taggedItem), rows);
}

export async function viewableItem(db: Database, owner: OwnerId, id: string) {
  const row = await db.$client
    .prepare(`SELECT i.id,i.title,i.description,i.photo,i.video,i.tags FROM items i
    WHERE i.id=? AND ${viewableBy("i", "?")}`)
    .bind(id, owner, owner)
    .first<{ tags: string }>();
  return row && parse(taggedItem, { ...row, tags: JSON.parse(row.tags) as unknown });
}
