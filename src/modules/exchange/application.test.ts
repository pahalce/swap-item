import { expect, it } from "vite-plus/test";
import { exchangeActions } from "./application.ts";

it("回答の保存に失敗して回答数が増えない時、再試行を打ち切ること", async () => {
  // Arrange
  let attempts = 0;
  const actions = exchangeActions(
    {
      offers: async () => [],
      pendingParticipants: async () => [
        { owner: "a", decision: null },
        { owner: "b", decision: null },
      ],
      saveDecision: async () => {
        attempts++;
        if (attempts > 1) {
          throw new Error("同じ回答数で再試行されました");
        }
        return false;
      },
    },
    "a",
  );

  // Act
  const result = await actions.respond({ proposalId: "p", decision: "approve" });

  // Assert
  expect(result).toHaveProperty("error");
  expect(attempts).toBe(1);
});
