import type { MatchingReport } from "../../../modules/matching/domain.ts";
import type { OwnerId } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import { published } from "./items.ts";

const pending = (answered: boolean) => `(SELECT count(*) FROM participants t
  JOIN proposals p ON p.id=t.proposal WHERE t.owner=items.owner AND p.status='pending'
  AND t.decision IS ${answered ? "NOT NULL" : "NULL"})`;

export async function currentReport(
  db: Database,
  owner: OwnerId,
  now: number,
): Promise<MatchingReport | null> {
  const row = await db.$client
    .prepare(`SELECT sum(${published("items")}) searching,
      sum(exchanged=0 AND search_text IS NULL) unpublished, sum(exchanged) exchanged,
      ${pending(false)} unanswered, ${pending(true)} waiting
      FROM items WHERE owner=? GROUP BY owner`)
    .bind(owner)
    .first<Omit<MatchingReport, "checkedAt">>();
  return row && { checkedAt: now, ...row };
}
