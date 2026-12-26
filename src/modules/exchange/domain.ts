import type { InferOutput } from "valibot";
import {
  brand,
  literal,
  minLength,
  nullable,
  number,
  object,
  picklist,
  pipe,
  regex,
  strictObject,
  string,
  variant,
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
// Why the participant would want the item they receive. Proposals created before
// the matched tags were stored only have the sentence written at that time.
const matched = variant("kind", [
  object({ kind: literal("criteria"), tags }),
  object({ kind: literal("interest") }),
  object({ kind: literal("legacy"), text: string() }),
]);
export const offer = object({
  id: proposalId,
  status,
  decision: nullable(decision),
  matched,
  size: number(),
  approvals: number(),
  give: itemView,
  receive: object({ ...itemView.entries, tags }),
});
export type Offer = InferOutput<typeof offer>;
export const participant = object({ owner: ownerId, decision: nullable(decision) });
export type Participant = InferOutput<typeof participant>;

export type Change = InferOutput<typeof respondInput> & {
  owner: OwnerId;
  // The number of votes read. Votes are never changed, so it works as a version.
  expectedVotes: number;
  status: "pending" | "accepted" | "declined";
};

// `participants` are those of a pending proposal: empty once it is closed or unknown.
// A stranger learns nothing more than that there is nothing to answer.
export function recordDecision(
  participants: ReadonlyArray<Participant>,
  owner: OwnerId,
  input: InferOutput<typeof respondInput>,
): Result<Change, "proposal_unavailable" | "already_answered"> {
  const self = participants.find((member) => member.owner === owner);
  if (participants.length < 2 || !self) {
    return err("proposal_unavailable");
  }
  if (self.decision !== null) {
    return err("already_answered");
  }
  const others = participants.filter((member) => member.owner !== owner);
  const declined =
    input.decision === "decline" || others.some((member) => member.decision === "decline");
  const unanimous = others.every((member) => member.decision === "approve");
  return ok({
    ...input,
    owner,
    expectedVotes: participants.filter((member) => member.decision !== null).length,
    status: declined ? "declined" : unanimous ? "accepted" : "pending",
  });
}
