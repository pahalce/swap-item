import { array, parse } from "valibot";
import { describe, it, expect } from "vite-plus/test";
import { ownerId } from "../shared/domain.ts";
import { participant, proposalId, recordDecision } from "./domain.ts";

const members = (input: Array<{ owner: string; decision: "approve" | "decline" | null }>) =>
  parse(array(participant), input);
const proposal = parse(proposalId, "p");

describe("交換の意思決定", () => {
  it.each([
    { previous: null, decision: "approve", status: "pending" },
    { previous: "approve", decision: "approve", status: "accepted" },
    { previous: "approve", decision: "decline", status: "declined" },
  ] as const)(
    "相手の回答が $previous で本人が $decision を選んだ時、状態が $status になること",
    ({ previous, decision, status }) => {
      // Arrange
      const participants = members([
        { owner: "a", decision: previous },
        { owner: "b", decision: null },
      ]);

      // Act
      const change = recordDecision(participants, parse(ownerId, "b"), {
        proposalId: proposal,
        decision,
      });

      // Assert
      expect(change).toMatchObject({ ok: true, value: { status } });
    },
  );

  it.each([
    { owner: "回答済み", error: "already_answered" },
    { owner: "参加者以外", error: "proposal_unavailable" },
  ])("$owner の利用者が辞退した時、$error として拒否されること", ({ owner, error }) => {
    // Arrange
    const participants = members([
      { owner: "回答済み", decision: "approve" },
      { owner: "未回答", decision: null },
    ]);

    // Act
    const change = recordDecision(participants, parse(ownerId, owner), {
      proposalId: proposal,
      decision: "decline",
    });

    // Assert
    expect(change).toEqual({ ok: false, error });
  });

  it("提案が終了して参加者を読み取れない時、回答できる提案がないとして拒否されること", () => {
    // Arrange
    const closed = members([]);

    // Act
    const change = recordDecision(closed, parse(ownerId, "a"), {
      proposalId: proposal,
      decision: "approve",
    });

    // Assert
    expect(change).toEqual({ ok: false, error: "proposal_unavailable" });
  });
});
