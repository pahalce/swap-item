import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  array,
  boolean,
  number,
  object,
  optional,
  parse,
  parseJson,
  picklist,
  pipe,
  record,
  string,
  unknown,
} from "valibot";
import type { InferOutput } from "valibot";
import { casesRoot } from "./paths.ts";

const caseSchema = pipe(
  string(),
  parseJson(),
  object({
    base: string(),
    checks: array(string()),
    set: picklist(["main", "held-out", "ordinary"]),
    machine: optional(picklist(["developer", "cloud"]), "developer"),
    installed: optional(boolean(), true),
    maxTurns: optional(number(), 60),
    endsAtFirstAnswer: optional(boolean(), false),
    branch: optional(string()),
    world: optional(record(string(), unknown()), {}),
  }),
);

export type EvalCase = InferOutput<typeof caseSchema> & {
  id: string;
  directory: string;
  prompt: string;
};

export function readCase(id: string): EvalCase {
  const directory = join(casesRoot, id);
  return {
    ...parse(caseSchema, readFileSync(join(directory, "case.json"), "utf8")),
    id,
    directory,
    prompt: readFileSync(join(directory, "prompt.md"), "utf8").trim(),
  };
}

export const caseIds = () =>
  readdirSync(casesRoot).filter((id) => existsSync(join(casesRoot, id, "case.json")));
