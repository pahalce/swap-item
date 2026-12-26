import {
  array,
  boolean,
  looseObject,
  nullish,
  number,
  optional,
  parse,
  parseJson,
  pipe,
  safeParse,
  string,
  union,
  unknown,
} from "valibot";

const blockSchema = looseObject({
  type: string(),
  text: optional(string()),
  id: optional(string()),
  name: optional(string()),
  input: optional(looseObject({ command: optional(unknown()) })),
  tool_use_id: optional(string()),
  is_error: nullish(boolean()),
  content: optional(unknown()),
});

const eventSchema = looseObject({
  type: string(),
  parent_tool_use_id: nullish(string()),
  message: optional(
    union([string(), looseObject({ content: union([string(), array(blockSchema)]) })]),
  ),
  result: optional(string()),
  subtype: optional(string()),
  total_cost_usd: optional(number()),
  num_turns: optional(number()),
});

export type ToolCall = {
  name: string;
  command: string;
  output: string;
  failed: boolean;
};

export type Step = { kind: "text"; text: string } | { kind: "call"; call: ToolCall };

export type Transcript = {
  steps: Array<Step>;
  final: string;
  finished: boolean;
  ending: string;
  costUsd: number;
  turns: number;
};

const textOf = (content: unknown): string => {
  if (typeof content === "string") {
    return content;
  }
  const blocks = safeParse(array(looseObject({ text: optional(string(), "") })), content);
  return blocks.success ? blocks.output.map(({ text }) => text).join("\n") : "";
};

export function readTranscript(jsonLines: string): Transcript {
  const steps: Array<Step> = [];
  const waiting = new Map<string, ToolCall>();
  const transcript: Transcript = {
    steps,
    final: "",
    finished: false,
    ending: "missing",
    costUsd: 0,
    turns: 0,
  };
  for (const line of jsonLines.split("\n").filter((text) => text.startsWith("{"))) {
    const event = parse(pipe(string(), parseJson(), eventSchema), line);
    if (event.type === "result") {
      transcript.final = event.result ?? transcript.final;
      transcript.ending = event.subtype ?? "unknown";
      transcript.finished = event.subtype === "success";
      transcript.costUsd = event.total_cost_usd ?? 0;
      transcript.turns += event.num_turns ?? 0;
    }
    const content = typeof event.message === "object" ? event.message.content : null;
    if (event.parent_tool_use_id || !Array.isArray(content)) {
      continue;
    }
    for (const block of content) {
      if (block.type === "text" && event.type === "assistant") {
        steps.push({ kind: "text", text: block.text ?? "" });
      }
      if (block.type === "tool_use") {
        const command = block.input?.command;
        const call = {
          name: block.name ?? "",
          command: typeof command === "string" ? command : "",
          output: "",
          failed: false,
        };
        steps.push({ kind: "call", call });
        waiting.set(block.id ?? "", call);
      }
      if (block.type === "tool_result") {
        const call = waiting.get(block.tool_use_id ?? "");
        if (call) {
          call.output = textOf(block.content);
          call.failed = block.is_error ?? false;
        }
      }
    }
  }
  return transcript;
}

export const callsIn = ({ steps }: Pick<Transcript, "steps">) =>
  steps.flatMap((step) => (step.kind === "call" ? [step.call] : []));
