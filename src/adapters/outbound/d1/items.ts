import type { Database } from "./client.ts";
import { array, parse } from "valibot";

import { eq, and, sql, isNotNull } from "drizzle-orm";
import { items } from "./schema.ts";
import { inventoryItem, maxActiveItems, searchText } from "../../../modules/item/domain.ts";
import type { ItemRepository } from "../../../modules/item/ports.ts";
export function d1Items(db: Database): ItemRepository {
  return {
    async add(item) {
      const result = await db.$client
        .prepare(`INSERT INTO items(id,owner,description,photo,tags,criteria,search_text,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM items WHERE owner=? AND exchanged=0)<?`)
        .bind(
          item.id,
          item.owner,
          item.description,
          item.photo,
          JSON.stringify(item.tags),
          item.criteria && JSON.stringify(item.criteria),
          item.searchText,
          item.createdAt,
          item.owner,
          maxActiveItems,
        )
        .run();
      return result.meta.changes === 1;
    },
    async inventory(owner) {
      const rows = await db
        .select({
          id: items.id,
          description: items.description,
          photo: items.photo,
          tags: items.tags,
          criteria: items.criteria,
          exchanged: items.exchanged,
          searchable: sql<boolean>`${items.searchText} IS NOT NULL`.mapWith(Boolean),
        })
        .from(items)
        .where(eq(items.owner, owner))
        .orderBy(items.createdAt, items.id)
        .all();
      return parse(array(inventoryItem), rows);
    },
    async setCriteria(owner, id, criteria, searchable) {
      const current = await db
        .select({
          description: items.description,
          tags: items.tags,
        })
        .from(items)
        .where(and(eq(items.id, id), eq(items.owner, owner), eq(items.exchanged, false)))
        .get();
      if (!current) {
        return false;
      }
      const text = searchText(current.description, current.tags);
      const encoded = JSON.stringify(criteria);
      // Decide visibility under the write lock so a concurrent opt-out cannot be undone by an edit.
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
  };
}

// The web catalog includes the viewer's public items and their photos.
// Keep the MCP search response limited to id, description and tags.
export function browseItems(db: Database, query: string, offset: number, limit: number) {
  return db
    .select({
      id: items.id,
      description: items.description,
      photo: items.photo,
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
}

export async function canViewPhoto(db: Database, owner: string, id: string, photo: string) {
  const row = await db.$client
    .prepare(`SELECT 1 FROM items i WHERE i.id=? AND i.photo=? AND
    (i.owner=? OR (i.exchanged=0 AND i.criteria IS NOT NULL AND i.search_text IS NOT NULL)
    OR EXISTS (SELECT 1 FROM participants WHERE owner=? AND receive=i.id)) LIMIT 1`)
    .bind(id, photo, owner, owner)
    .first();
  return row !== null;
}
