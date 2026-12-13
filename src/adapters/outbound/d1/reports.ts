import { eq } from "drizzle-orm";
import type { OwnerId } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import { matchingReports } from "./schema.ts";

// Aggregate items and proposals separately: one item can have several pending offers.
export async function publishReports(db: Database, now: number) {
  await db.$client.batch([
    db.$client.prepare("DELETE FROM matching_reports WHERE owner NOT IN (SELECT owner FROM items)"),
    db.$client
      .prepare(`WITH pending AS (
      SELECT t.owner, sum(t.decision IS NULL) unanswered, sum(t.decision IS NOT NULL) waiting
      FROM participants t JOIN proposals p ON p.id=t.proposal
      WHERE p.status='pending' GROUP BY t.owner
    )
    INSERT OR REPLACE INTO matching_reports(owner,checked_at,searching,drafts,unanswered,waiting,exchanged)
    SELECT i.owner, ?, sum(i.exchanged=0 AND i.criteria IS NOT NULL),
      sum(i.exchanged=0 AND i.criteria IS NULL), coalesce(p.unanswered,0),
      coalesce(p.waiting,0), sum(i.exchanged)
    FROM items i LEFT JOIN pending p ON i.owner=p.owner GROUP BY i.owner`)
      .bind(now),
  ]);
}

export async function latestReport(db: Database, owner: OwnerId) {
  const row = await db.select().from(matchingReports).where(eq(matchingReports.owner, owner)).get();
  if (!row) {
    return null;
  }
  const { checkedAt, searching, drafts, unanswered, waiting, exchanged } = row;
  return { checkedAt, searching, drafts, unanswered, waiting, exchanged };
}
