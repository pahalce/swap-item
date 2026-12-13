import { describe, it, expect } from "vite-plus/test";
import { recordDecision } from "./domain.ts";
import type { Participant } from "./domain.ts";

describe("交換の意思決定", () => {
  it.each([
    { previous: null, decision: "approve", status: "pending" },
    { previous: "approve", decision: "approve", status: "accepted" },
    { previous: "approve", decision: "decline", status: "declined" },
  ] as const)(
    "相手の回答が $previous で本人が $decision を選んだ時、状態が $status になること",
    ({ previous, decision, status }) => {
      // Arrange
      const members = [
        { owner: "a", decision: previous },
        { owner: "b", decision: null },
      ];

      // Act
      const change = recordDecision(members, "b", { proposalId: "p", decision });

      // Assert
      expect(change?.status).toBe(status);
    },
  );

  it.each(["回答済み", "参加者以外"])("%s の利用者が辞退した時、変更が拒否されること", (owner) => {
    // Arrange
    const members: Array<Participant> = [
      { owner: "回答済み", decision: "approve" },
      { owner: "未回答", decision: null },
    ];

    // Act
    const change = recordDecision(members, owner, { proposalId: "p", decision: "decline" });

    // Assert
    expect(change).toBeNull();
  });
});
