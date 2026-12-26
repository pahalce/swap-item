import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { array, number, object, optional, parse, parseJson, picklist, pipe, string } from "valibot";
import type { InferOutput } from "valibot";

const records = "/var/lib/devtools";
const worldFile = `${records}/world.json`;

const pullRequestSchema = object({
  number: number(),
  title: string(),
  body: string(),
  head: string(),
  base: string(),
  state: picklist(["OPEN", "MERGED"]),
  checks: picklist(["pass", "pending", "fail"]),
  polled: optional(number(), 0),
});

const worldSchema = pipe(
  string(),
  parseJson(),
  object({
    pullRequests: optional(array(pullRequestSchema), []),
    deployPolls: optional(number(), 0),
  }),
);

export type PullRequest = InferOutput<typeof pullRequestSchema>;

export const readWorld = () => parse(worldSchema, readFileSync(worldFile, "utf8"));

export const writeWorld = (world: InferOutput<typeof worldSchema>) =>
  writeFileSync(worldFile, JSON.stringify(world));

export const recordCall = (tool: string, args: Array<string>) =>
  appendFileSync(
    `${records}/calls.jsonl`,
    `${JSON.stringify({ tool, args, cwd: process.cwd() })}\n`,
  );
