import type { Database } from "./client.ts";
import { array, parse } from "valibot";

import { eq } from "drizzle-orm";
import { items } from "./schema.ts";
import { inventoryItem, maxActiveItems } from "../../../modules/item/domain.ts";
import type { ItemRepository } from "../../../modules/item/ports.ts";
export function d1Items(db: Database): ItemRepository {
  return {
    async add(item) {
      const result = await db.$client
        .prepare(`INSERT INTO items(id,owner,description,photo,tags)
      SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM items WHERE owner=? AND exchanged=0)<?`)
        .bind(
          item.id,
          item.owner,
          item.description,
          item.photo,
          JSON.stringify(item.tags),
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
        })
        .from(items)
        .where(eq(items.owner, owner))
        .all();
      return parse(array(inventoryItem), rows);
    },
    async setCriteria(owner, id, criteria) {
      const [update] = await db.$client.batch([
        db.$client
          .prepare(`UPDATE items SET criteria=?,revision=revision+1
      WHERE id=? AND owner=? AND exchanged=0 AND criteria IS NOT ?`)
          .bind(JSON.stringify(criteria), id, owner, JSON.stringify(criteria)),
        db.$client
          .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending' AND changes()=1
      AND id IN (SELECT proposal FROM participants WHERE give=? AND owner=?)`)
          .bind(id, owner),
      ]);
      return (
        !!update?.meta.changes ||
        !!(await db.$client
          .prepare("SELECT 1 FROM items WHERE id=? AND owner=? AND exchanged=0 AND criteria=?")
          .bind(id, owner, JSON.stringify(criteria))
          .first())
      );
    },
  };
}
