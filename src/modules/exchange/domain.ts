import type { InferOutput } from "valibot";
import {
  brand,
  minLength,
  nullable,
  number,
  object,
  picklist,
  pipe,
  regex,
  strictObject,
  string,
} from "valibot";

import { itemView, tags } from "../item/domain.ts";
import { err, ok, ownerId } from "../shared/domain.ts";
import type { OwnerId, Result } from "../shared/domain.ts";

export const proposalId = pipe(string(), minLength(1), brand("ProposalId"));
export type ProposalId = InferOutput<typeof proposalId>;

export const decision = picklist(["approve", "decline"]);
export const status = picklist(["pending", "accepted", "declined", "cancelled"]);
export const respondInput = strictObject({
  proposalId: pipe(string(), regex(/^[a-f0-9]{64}$/), brand("ProposalId")),
  decision,
});
export const offer = object({
  id: proposalId,
  status,
  decision: nullable(decision),
  approvals: number(),
  give: itemView,
  receive: object({ ...itemView.entries, tags }),
});
export type Offer = InferOutput<typeof offer>;
export const canSeeReceived = ({ status }: Offer) => status === "pending" || status === "accepted";
export const participant = object({ owner: ownerId, decision: nullable(decision) });
export type Participant = InferOutput<typeof participant>;

export type Change = InferOutput<typeof respondInput> & {
  owner: OwnerId;
  expectedVotes: number;
  status: "pending" | "accepted" | "declined";
};

export function recordDecision(
  participants: ReadonlyArray<Participant>,
  owner: OwnerId,
  input: InferOutput<typeof respondInput>,
): Result<Change, "proposal_unavailable" | "already_answered"> {
  const self = participants.find((member) => member.owner === owner);
  const other = participants.find((member) => member.owner !== owner);
  if (!self || !other) {
    return err("proposal_unavailable");
  }
  if (self.decision !== null) {
    return err("already_answered");
  }
  return ok({
    ...input,
    owner,
    expectedVotes: participants.filter((member) => member.decision !== null).length,
    status:
      input.decision === "decline"
        ? "declined"
        : other.decision === "approve"
          ? "accepted"
          : "pending",
  });
}
