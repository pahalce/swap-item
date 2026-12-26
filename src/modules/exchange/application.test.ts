import { array, parse } from "valibot";
import { expect, it } from "vite-plus/test";
import { ownerId } from "../shared/domain.ts";
import { exchangeActions } from "./application.ts";
import { participant, proposalId } from "./domain.ts";

it("回答の保存に失敗して回答数が増えない時、再試行を打ち切ること", async () => {
  // Arrange
  let attempts = 0;
  const actions = exchangeActions(
    {
      offers: async () => [],
      unanswered: async () => 0,
      pendingParticipants: async () =>
        parse(array(participant), [
          { owner: "a", decision: null },
          { owner: "b", decision: null },
        ]),
      saveDecision: async () => {
        attempts++;
        if (attempts > 1) {
          throw new Error("同じ回答数で再試行されました");
        }
        return false;
      },
    },
    parse(ownerId, "a"),
  );

  // Act
  const result = await actions.respond({ proposalId: parse(proposalId, "p"), decision: "approve" });

  // Assert
  expect(result).toEqual({ ok: false, error: "proposal_unavailable" });
  expect(attempts).toBe(1);
});
