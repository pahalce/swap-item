import type { InferOutput } from "valibot";
import { nullable, number, object, picklist, pipe, regex, strictObject, string } from "valibot";

import { itemView, listing } from "../item/domain.ts";

export const decision = picklist(["approve", "decline"]);
export const status = picklist(["pending", "accepted", "declined", "cancelled"]);
export const respondInput = strictObject({
  proposalId: pipe(string(), regex(/^[a-f0-9]{64}$/)),
  decision,
});
export const offer = object({
  id: string(),
  status,
  decision: nullable(decision),
  reason: string(),
  size: number(),
  give: itemView,
  receive: object({ ...itemView.entries, tags: listing.entries.tags }),
});
export const participant = object({ owner: string(), decision: nullable(decision) });
export type Participant = InferOutput<typeof participant>;

export function recordDecision(
  participants: ReadonlyArray<Participant>,
  owner: string,
  input: InferOutput<typeof respondInput>,
) {
  if (
    participants.length < 2 ||
    !participants.some((member) => member.owner === owner && member.decision === null)
  ) {
    return null;
  }
  const others = participants.filter((member) => member.owner !== owner);
  const declined =
    input.decision === "decline" || others.some((member) => member.decision === "decline");
  const unanimous = others.every((member) => member.decision === "approve");
  const nextStatus = declined ? "declined" : unanimous ? "accepted" : "pending";
  return {
    ...input,
    owner,
    expectedVotes: participants.filter((member) => member.decision !== null).length,
    status: nextStatus,
  } as const;
}
