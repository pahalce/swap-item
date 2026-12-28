import { array, parse } from "valibot";
import { holding } from "../../../modules/matching/domain.ts";
import type { OwnerId } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import { published } from "./items.ts";

const pending = (answered: boolean) => `(SELECT count(*) FROM participants m
  JOIN proposals p ON p.id=m.proposal WHERE m.give=i.id AND p.status='pending'
  AND m.decision IS ${answered ? "NOT NULL" : "NULL"})`;

export async function holdingsOf(db: Database, owner: OwnerId) {
  const { results } = await db.$client
    .prepare(`SELECT i.id,i.title,
      CASE WHEN i.exchanged THEN 'exchanged' WHEN ${published("i")} THEN 'listed' ELSE 'private' END status,
      (SELECT count(*) FROM interests f JOIN items t ON t.id=f.target
        WHERE f.give=i.id AND ${published("t")}
        AND NOT EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
          WHERE m.give=f.give AND m.receive=f.target AND p.status='declined')) liveLikes,
      ${pending(false)} unanswered, ${pending(true)} waiting
      FROM items i WHERE i.owner=? ORDER BY i.created_at,i.id`)
    .bind(owner)
    .all();
  return parse(array(holding), results);
}
