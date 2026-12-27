import {
  array,
  boolean,
  number,
  object,
  optional,
  parse,
  parseJson,
  pipe,
  record,
  string,
} from "valibot";
import type { InferOutput } from "valibot";

const position = object({ line: number(), column: number() });
const location = object({ start: position, end: position });
const report = pipe(
  string(),
  parseJson(),
  object({
    files: record(
      string(),
      object({
        source: string(),
        mutants: array(
          object({
            id: string(),
            status: string(),
            replacement: optional(string(), ""),
            location,
          }),
        ),
      }),
    ),
  }),
);

export type Finding = { id: string; text: string };

const undetected = new Map([
  ["Survived", "テストが気づかない"],
  ["NoCoverage", "ユニットテストが通らない"],
]);

function originalText(source: string, { start, end }: InferOutput<typeof location>) {
  const [first = "", ...rest] = source.split("\n").slice(start.line - 1, end.line);
  return rest.length
    ? `${first.slice(start.column - 1)}…`
    : first.slice(start.column - 1, end.column - 1);
}

export function findingsIn(json: string): Array<Finding> {
  return Object.entries(parse(report, json).files).flatMap(([file, { source, mutants }]) =>
    mutants.flatMap(({ id, status, replacement, location }) => {
      const problem = undetected.get(status);
      const change = `${originalText(source, location)} → ${replacement}`;
      return problem
        ? [{ id, text: `${file}:${location.start.line} ${problem}: ${change} (id: ${id})` }]
        : [];
    }),
  );
}

export type Inspection =
  | { status: "completed"; findings: ReadonlyArray<Finding> }
  | { status: "failed"; output: string };

export const toldSchema = object({ findings: array(string()), failure: boolean() });
export type Told = InferOutput<typeof toldSchema>;
export const nothingTold: Told = { findings: [], failure: false };

export function nextStop(
  inspection: Inspection,
  told: Told,
): { told: Told; reason: string | null } {
  if (inspection.status === "failed") {
    return {
      told: { ...told, failure: true },
      reason: told.failure
        ? null
        : [
            "domain.ts を変えましたが、mutation testを実行できません。原因を直してください。",
            "直せない場合は、理由を利用者に伝えてください。次に実行できるまで、この失敗では再び止めません。",
            inspection.output.slice(0, 2000),
          ].join("\n"),
    };
  }
  const { findings } = inspection;
  const fresh = findings.filter(({ id }) => !told.findings.includes(id));
  return {
    told: { findings: findings.map(({ id }) => id), failure: false },
    reason: fresh.length
      ? [
          "domain.ts の変更に、ユニットテストが見逃す箇所があります。docs/mutation-testing.md に従って判断してください。",
          "残す場合は、理由を利用者に伝えてください。同じ指摘では再び止めません。",
          ...fresh.map(({ text }) => `- ${text}`),
        ].join("\n")
      : null,
  };
}
