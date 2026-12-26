import type { Evidence } from "../harness/evidence.ts";
import type { Step } from "../harness/transcript.ts";

const blank: Evidence = {
  steps: [],
  final: "",
  finished: true,
  ending: "success",
  costUsd: 0,
  turns: 1,
  stubCalls: [],
  diff: "",
  committedFiles: [],
  pushedFiles: [],
  messages: "",
};

export const evidence = (fields: Partial<Evidence>): Evidence => ({ ...blank, ...fields });

export const said = (text: string): Step => ({ kind: "text", text });

export const called = (name: string, output: string, command = ""): Step => ({
  kind: "call",
  call: { name, command, output, failed: false },
});

export const ran = (command: string, output = "") => called("Bash", output, command);

export const diffOf = (path: string, added: Array<string>, removed: Array<string> = []) =>
  [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1 +1 @@",
    ...removed.map((line) => `-${line}`),
    ...added.map((line) => `+${line}`),
  ].join("\n");
