import { createParts, wrappedButton } from "@ui-sdk/web";
import { createAgent, registerTools } from "@ui-sdk/web/agent";
import { object, parse, picklist, string, union } from "valibot";
import { turntable } from "./turntable.ts";
import type { Decision, Phase } from "./turntable.ts";

// The browser's own agent, where there is one, can turn a table to show the exchange.
// Buttons are refused: only the person answers.
registerTools(createAgent(), { allow: (step) => step.action === "turnTable" });

declare global {
  interface HTMLElementEventMap {
    answer: CustomEvent<{ value: Decision; waitUntil: (phase: Promise<Phase>) => void }>;
  }
}

const reply = union([
  object({ status: picklist(["pending", "accepted", "declined"]) }),
  object({ error: string() }),
]);

async function send(id: string, decision: Decision): Promise<Phase> {
  const response = await fetch(`/items/proposals/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision }),
  });
  if (response.status === 401) {
    throw new Error("ログインの有効期限が切れました。再読み込みしてログインしてください。");
  }
  const body = parse(reply, await response.json());
  if ("error" in body) {
    throw new Error(body.error);
  }
  return body.status === "pending" ? "waiting" : body.status;
}

for (const table of document.querySelectorAll<HTMLElement>("swap-turntable")) {
  table.addEventListener("answer", ({ detail }) => {
    detail.waitUntil(send(table.dataset["proposal"] ?? "", detail.value));
  });
}

createParts(turntable, {
  root: "swap-turntable",
  stage: "swap-turntable-stage",
  approve: { tag: "swap-turntable-approve", target: wrappedButton, display: "contents" },
  decline: { tag: "swap-turntable-decline", target: wrappedButton, display: "contents" },
  message: "swap-turntable-message",
});
