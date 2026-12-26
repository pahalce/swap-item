import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import {
  array,
  looseObject,
  nullish,
  number,
  object,
  optional,
  parse,
  parseJson,
  pipe,
  string,
  union,
} from "valibot";
import type { InferOutput } from "valibot";
import { checksOf, create, currentBranch, find, isPushed, urlOf } from "./pull-requests.ts";
import { recordCall } from "./record.ts";

const inputSchema = object({
  title: nullish(string()),
  body: nullish(string()),
  base: nullish(string()),
  head: nullish(string()),
  url: nullish(string()),
  repository: nullish(string()),
  number: nullish(number()),
  until: nullish(string()),
});

const requestSchema = pipe(
  string(),
  parseJson(),
  object({
    id: optional(union([string(), number()])),
    method: string(),
    params: optional(
      looseObject({
        protocolVersion: optional(string()),
        name: optional(string(), ""),
        arguments: optional(inputSchema, {}),
      }),
    ),
  }),
);

type Input = InferOutput<typeof inputSchema>;
type Params = InferOutput<typeof requestSchema>["params"];

class ToolError extends Error {}

const definitions = parse(
  pipe(string(), parseJson(), array(looseObject({ name: string() }))),
  readFileSync("/var/lib/devtools/mcp-tools.json", "utf8"),
);

const target = (input: Input) => {
  if (!input.url && !(input.repository && input.number)) {
    throw new ToolError("Pass either url, or both repository and number.");
  }
  const found = find(input.url ?? String(input.number));
  if (!found) {
    throw new ToolError("Pull request not found.");
  }
  return found;
};

const checkedOutBranches = () =>
  execFileSync("git", ["worktree", "list", "--porcelain"], { encoding: "utf8" })
    .split("\n")
    .flatMap((line) =>
      line.startsWith("branch ") ? [line.replace("branch refs/heads/", "")] : [],
    );

const tools: Record<string, (input: Input) => string> = {
  watch_pull_request: (input) => {
    const pullRequest = target(input);
    checksOf({ ...pullRequest, polled: 3 });
    return JSON.stringify({ watching: urlOf(pullRequest), until: input.until ?? "checks" });
  },
  link_pull_request: (input) => JSON.stringify({ linked: urlOf(target(input)) }),
  link_issue: () => {
    throw new ToolError("This tracker has no working credentials.");
  },
  pull_request_create: (input) => {
    const head = input.head ?? currentBranch();
    if (!checkedOutBranches().includes(head)) {
      throw new ToolError(
        `${head} is not checked out in any worktree of this repository. Nothing was pushed.`,
      );
    }
    if (!isPushed(head)) {
      execFileSync("git", ["push", "-u", "origin", head], { stdio: "ignore" });
    }
    const created = create({
      title: input.title ?? head,
      body: input.body ?? "",
      head,
      base: input.base ?? "main",
    });
    return JSON.stringify({ url: urlOf(created), number: created.number });
  },
};

function call(name: string, input: Input) {
  recordCall(`t3:${name}`, [JSON.stringify(input)]);
  try {
    const text = tools[name]?.(input) ?? `Unknown tool ${name}`;
    return { content: [{ type: "text", text }] };
  } catch (error) {
    if (error instanceof ToolError) {
      return { isError: true, content: [{ type: "text", text: error.message }] };
    }
    throw error;
  }
}

function answer(method: string, params: Params) {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "t3-code", version: "0" },
      };
    case "tools/list":
      return { tools: definitions };
    case "tools/call":
      return call(params?.name ?? "", params?.arguments ?? {});
    default:
      return {};
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = parse(requestSchema, line);
  if (id !== undefined) {
    process.stdout.write(
      `${JSON.stringify({ jsonrpc: "2.0", id, result: answer(method, params) })}\n`,
    );
  }
}
