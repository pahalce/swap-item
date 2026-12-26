import { nullable, object, parse } from "valibot";
import { proposalId } from "../../../modules/exchange/domain.ts";
import type { MatchingRepository } from "../../../modules/matching/ports.ts";
import type { Database } from "./client.ts";

export function d1Matching({ $client: client }: Database): MatchingRepository {
  return {
    async matchIfMutual({ itemId, targetId }, newId, createdAt) {
      const [, , open] = await client.batch([
        client
          .prepare(`INSERT INTO proposals(id,created_at)
          SELECT ?,? FROM interests mine JOIN interests theirs
            ON theirs.give=mine.target AND theirs.target=mine.give
          WHERE mine.give=? AND mine.target=?
          AND NOT EXISTS (SELECT 1 FROM items WHERE id IN (mine.give,theirs.give) AND exchanged=1)
          AND NOT EXISTS (SELECT 1 FROM participants m JOIN proposals p ON p.id=m.proposal
            WHERE m.give=mine.give AND m.receive=mine.target AND p.status IN ('pending','declined'))`)
          .bind(newId, createdAt, itemId, targetId),
        client
          .prepare(`INSERT INTO participants(proposal,owner,give,receive,reason,interest_id)
          SELECT p.id,g.owner,f.give,f.target,'',f.id
          FROM proposals p JOIN interests f
            ON (f.give=? AND f.target=?) OR (f.give=? AND f.target=?)
          JOIN items g ON g.id=f.give WHERE p.id=?`)
          .bind(itemId, targetId, targetId, itemId, newId),
        client
          .prepare(`SELECT p.id FROM participants m JOIN proposals p ON p.id=m.proposal
          WHERE m.give=? AND m.receive=? AND p.status='pending'`)
          .bind(itemId, targetId),
      ]);
      return parse(nullable(object({ id: proposalId })), open?.results[0] ?? null)?.id ?? null;
    },
  };
}
