import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { array, looseObject, parse, parseJson, pipe, string } from "valibot";
import { graders } from "../graders/index.ts";
import type { Verdict } from "../graders/verdict.ts";
import type { EvalCase } from "./case.ts";
import { readStubCalls } from "./evidence.ts";
import type { Evidence } from "./evidence.ts";
import { runsRoot } from "./paths.ts";
import { readTranscript } from "./transcript.ts";

const say = (text: string) => process.stdout.write(`${text}\n`);

const everyRunIsCheckedFor = ["language", "zsh-errors"];

const changesSchema = pipe(
  string(),
  parseJson(),
  looseObject({
    diff: string(),
    committedFiles: array(string()),
    pushedFiles: array(string()),
    messages: string(),
  }),
);

type Trial = { evalCase: EvalCase; variant: string; index: number };
type Graded = Verdict & {
  id: string;
  check: string;
  variant: string;
  index: number;
  costUsd: number;
  ending: string;
};

function readEvidence(directory: string): Evidence {
  const read = (name: string) => readFileSync(join(directory, name), "utf8");
  return {
    ...readTranscript(read("transcript.jsonl")),
    ...parse(changesSchema, read("changes.json")),
    stubCalls: readStubCalls(read("records/calls.jsonl")),
  };
}

export async function gradeRuns(label: string, trials: Array<Trial>): Promise<Array<Graded>> {
  const graded = await Promise.all(
    trials.map(async ({ evalCase, variant, index }) => {
      const directory = join(runsRoot, label, evalCase.id, variant, String(index));
      if (!existsSync(join(directory, "changes.json"))) {
        return [];
      }
      const evidence = readEvidence(directory);
      const { costUsd, ending } = evidence;
      const checks = [...new Set([...evalCase.checks, ...everyRunIsCheckedFor])];
      const verdicts = await Promise.all(
        checks.map(async (check) => {
          const grader = graders[check];
          if (!grader) {
            throw new Error(`Unknown check ${check} in ${evalCase.id}`);
          }
          const verdict = await grader(evidence);
          return { ...verdict, id: evalCase.id, check, variant, index, costUsd, ending };
        }),
      );
      writeFileSync(join(directory, "verdicts.json"), JSON.stringify(verdicts, null, 2));
      return verdicts;
    }),
  );
  return graded.flat();
}

const tally = (verdicts: Array<Graded>) => {
  const exercised = verdicts.filter(({ outcome }) => outcome !== "not-exercised");
  const passed = exercised.filter(({ outcome }) => outcome === "pass");
  const skipped = verdicts.length - exercised.length;
  return `${passed.length}/${exercised.length}${skipped > 0 ? ` (対象外${skipped})` : ""}`;
};

export function printTable(graded: Array<Graded>) {
  const variants = [...new Set(graded.map(({ variant }) => variant))];
  const rows = Map.groupBy(graded, ({ id, check }) => `${id} | ${check}`);
  say(`| case | check | ${variants.join(" | ")} |`);
  say(`|---|---|${variants.map(() => "---|").join("")}`);
  for (const [name, verdicts] of [...rows].toSorted(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const cells = variants.map((variant) =>
      tally(verdicts.filter((verdict) => verdict.variant === variant)),
    );
    say(`| ${name} | ${cells.join(" | ")} |`);
  }
  for (const { id, check, variant, index, reason, outcome } of graded) {
    if (outcome === "fail") {
      say(`${id}/${variant}/${index} ${check}: ${reason}`);
    }
  }
  const costs = new Map(
    graded.map(({ id, variant, index, costUsd }) => [`${id}/${variant}/${index}`, costUsd]),
  );
  const total = [...costs.values()].reduce((sum, cost) => sum + cost, 0);
  say(`${costs.size}回、$${total.toFixed(2)}`);
}
