import type { Database } from "./client.ts";
import { array, parse } from "valibot";

import { offer, participant } from "../../../modules/exchange/domain.ts";
import { viewableBy } from "./items.ts";
import type { ProposalRepository } from "../../../modules/exchange/ports.ts";

export const unansweredBy = (owner: string) =>
  `participants m JOIN proposals p ON p.id=m.proposal
    WHERE m.owner=${owner} AND m.decision IS NULL AND p.status='pending'`;
type Row = { give: string; receive: string };

export function d1Proposals(db: Database): ProposalRepository {
  return {
    async offers(owner, latestUnansweredOnly = false) {
      const { results } = await db.$client
        .prepare(`SELECT p.id,p.status,m.decision,
    (SELECT count(*) FROM participants WHERE proposal=p.id AND decision='approve') AS approvals,
    json_object('id',g.id,'title',g.title,'description',g.description,'photo',g.photo,'video',g.video) give,
    json_object('id',r.id,'title',r.title,'description',r.description,'photo',r.photo,'video',r.video,'tags',json(r.tags),
      'viewable',${viewableBy("r", "m.owner")}) receive
    FROM participants m JOIN proposals p ON p.id=m.proposal
    JOIN items g ON g.id=m.give JOIN items r ON r.id=m.receive
    WHERE m.owner=? AND (?=0 OR (p.status='pending' AND m.decision IS NULL))
    ORDER BY p.created_at DESC,p.id LIMIT ?`)
        .bind(owner, Number(latestUnansweredOnly), latestUnansweredOnly ? 3 : -1)
        .all<Row>();
      return results.map((row) =>
        parse(offer, {
          ...row,
          give: JSON.parse(row.give) as unknown,
          receive: JSON.parse(row.receive) as unknown,
        }),
      );
    },
    async countUnanswered(owner) {
      const count = await db.$client
        .prepare(`SELECT count(*) AS n FROM ${unansweredBy("?")}`)
        .bind(owner)
        .first<number>("n");
      return count ?? 0;
    },
    async pendingParticipants(id) {
      const { results } = await db.$client
        .prepare(`SELECT m.owner,m.decision FROM participants m
JOIN proposals p ON p.id=m.proposal WHERE p.id=? AND p.status='pending'`)
        .bind(id)
        .all();
      return parse(array(participant), results);
    },
    async saveDecisionIfVotesUnchanged({ proposalId: id, owner, decision, expectedVotes, status }) {
      const [vote] = await db.$client.batch([
        db.$client
          .prepare(`UPDATE participants SET decision=? WHERE proposal=? AND owner=? AND decision IS NULL
      AND EXISTS (SELECT 1 FROM proposals WHERE id=? AND status='pending')
      AND (SELECT count(decision) FROM participants WHERE proposal=?)=?`)
          .bind(decision, id, owner, id, id, expectedVotes),
        db.$client
          .prepare("UPDATE proposals SET status=? WHERE id=? AND changes()=1")
          .bind(status, id),
        db.$client
          .prepare(`UPDATE items SET exchanged=1 WHERE changes()=1 AND ?='accepted'
      AND id IN (SELECT give FROM participants WHERE proposal=?)`)
          .bind(status, id),
        db.$client
          .prepare(`UPDATE proposals SET status='cancelled' WHERE status='pending' AND changes()>0
      AND id IN (SELECT proposal FROM participants WHERE give IN
        (SELECT give FROM participants WHERE proposal=?))`)
          .bind(id),
      ]);
      return vote?.meta.changes === 1;
    },
  };
}
