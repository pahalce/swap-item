import { z } from "zod";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { items } from "./db/schema.ts";

export function inventory(db: D1Database, owner: string) {
  return drizzle(db)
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
}

export async function setCriteria(
  db: D1Database,
  owner: string,
  id: string,
  criteria: Array<Array<string>>,
) {
  const [update] = await db.batch([
    db
      .prepare(`UPDATE items SET criteria=?,revision=revision+1
      WHERE id=? AND owner=? AND exchanged=0 AND criteria IS NOT ?`)
      .bind(JSON.stringify(criteria), id, owner, JSON.stringify(criteria)),
    db
      .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending' AND changes()=1
      AND id IN (SELECT proposal FROM participants WHERE give=? AND owner=?)`)
      .bind(id, owner),
  ]);
  return (
    update?.meta.changes ||
    !!(await db
      .prepare("SELECT 1 FROM items WHERE id=? AND owner=? AND exchanged=0 AND criteria=?")
      .bind(id, owner, JSON.stringify(criteria))
      .first())
  );
}

export async function offers(db: D1Database, owner: string) {
  const { results } = await db
    .prepare(`SELECT p.id,p.status,m.decision,m.reason,
    (SELECT count(*) FROM participants WHERE proposal=p.id) AS size,
    g.id giveId,g.description giveDescription,g.photo givePhoto,
    r.id receiveId,r.description receiveDescription,r.photo receivePhoto,r.tags receiveTags
    FROM participants m JOIN proposals p ON p.id=m.proposal
    JOIN items g ON g.id=m.give JOIN items r ON r.id=m.receive
    WHERE m.owner=? ORDER BY p.created_at DESC,p.id`)
    .bind(owner)
    .all<{
      id: string;
      status: string;
      decision: string | null;
      reason: string;
      size: number;
      giveId: string;
      giveDescription: string | null;
      givePhoto: string | null;
      receiveId: string;
      receiveDescription: string | null;
      receivePhoto: string | null;
      receiveTags: string;
    }>();
  return results.map((row) => ({
    id: row.id,
    status: row.status,
    decision: row.decision,
    reason: row.reason,
    size: row.size,
    give: { id: row.giveId, description: row.giveDescription, photo: row.givePhoto },
    receive: {
      id: row.receiveId,
      description: row.receiveDescription,
      photo: row.receivePhoto,
      tags: z.array(z.string()).parse(JSON.parse(row.receiveTags)),
    },
  }));
}

export async function decide(
  db: D1Database,
  owner: string,
  id: string,
  decision: "approve" | "decline",
) {
  // D1 batches are atomic. Only the transaction recording the last approval
  // can consume these items and close all overlapping pending proposals.
  const [vote, , , , result] = await db.batch([
    db
      .prepare(`UPDATE participants SET decision=? WHERE proposal=? AND owner=? AND decision IS NULL
      AND EXISTS (SELECT 1 FROM proposals WHERE id=? AND status='pending')`)
      .bind(decision, id, owner, id),
    db
      .prepare(`UPDATE proposals SET status=CASE WHEN ?='decline' THEN 'declined' ELSE 'accepted' END
      WHERE id=? AND changes()=1 AND (?='decline' OR NOT EXISTS
        (SELECT 1 FROM participants WHERE proposal=? AND decision IS NOT 'approve'))`)
      .bind(decision, id, decision, id),
    db
      .prepare(`UPDATE items SET exchanged=1 WHERE changes()=1 AND ?='approve'
      AND id IN (SELECT give FROM participants WHERE proposal=?)`)
      .bind(decision, id),
    db
      .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending' AND changes()>0
      AND id IN (SELECT proposal FROM participants WHERE give IN
        (SELECT give FROM participants WHERE proposal=?))`)
      .bind(id),
    db.prepare("SELECT status FROM proposals WHERE id=?").bind(id),
  ]);
  return vote?.meta.changes ? result?.results[0] : null;
}
