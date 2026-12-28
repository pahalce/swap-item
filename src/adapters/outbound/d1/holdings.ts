import { array, parse } from "valibot";
import { holding } from "../../../modules/matching/domain.ts";
import type { OwnerId } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import { undecided } from "./discovery.ts";
import { published } from "./items.ts";

const pending = (answered: boolean) => `(SELECT count(*) FROM participants m
  JOIN proposals p ON p.id=m.proposal WHERE m.give=g.id AND p.status='pending'
  AND m.decision IS ${answered ? "NOT NULL" : "NULL"})`;

export async function holdingsOf(db: Database, owner: OwnerId) {
  const { results } = await db.$client
    .prepare(`SELECT g.id,g.title,
      CASE WHEN g.exchanged THEN 'exchanged' WHEN ${published("g")} THEN 'listed' ELSE 'private' END status,
      (SELECT count(*) FROM interests f JOIN items t ON t.id=f.target
        WHERE f.give=g.id AND ${published("t")}
        AND NOT EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
          WHERE m.give=f.give AND m.receive=f.target AND p.status='declined')) liveLikes,
      ${published("g")} AND EXISTS (SELECT 1 FROM items i WHERE ${undecided("g.id", "g.owner")}) choosable,
      ${pending(false)} unanswered, ${pending(true)} waiting
      FROM items g WHERE g.owner=? ORDER BY g.created_at,g.id`)
    .bind(owner)
    .all();
  return parse(array(holding), results);
}
