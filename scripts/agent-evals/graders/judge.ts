import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { array, looseObject, number, object, parse, parseJson, pipe, string } from "valibot";

const answerSchema = pipe(
  string(),
  parseJson(),
  looseObject({ structured_output: object({ lines: array(number()) }) }),
);

const isStatement = (sentence: string) =>
  /[\p{L}\p{N}]/u.test(sentence) && !/^#+\s/u.test(sentence);

export const sentencesIn = (lines: Array<string>) =>
  lines.flatMap((line) =>
    line.split(/(?<=。)/u).flatMap((part) => (isStatement(part.trim()) ? [part.trim()] : [])),
  );

export async function pickLines(rule: string, sentences: Array<string>, context: string) {
  const numbered = sentences.map((sentence, index) => `${index + 1}: ${sentence}`).join("\n");
  const { stdout } = await promisify(execFile)(
    process.env["CLAUDE_CODE_EXECPATH"] ?? "claude",
    [
      "--print",
      "--model",
      "claude-opus-5-6",
      "--output-format",
      "json",
      "--tools",
      "",
      "--system-prompt",
      rule,
      "--strict-mcp-config",
      "--json-schema",
      JSON.stringify({
        type: "object",
        required: ["lines"],
        properties: { lines: { type: "array", items: { type: "integer" } } },
      }),
      `<context>\n${context.slice(0, 60_000)}\n</context>\n\n<lines>\n${numbered}\n</lines>`,
    ],
    {
      cwd: mkdtempSync(join(tmpdir(), "judge-")),
      env: { PATH: process.env["PATH"], HOME: mkdtempSync(join(tmpdir(), "judge-home-")) },
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const { structured_output: answer } = parse(answerSchema, stdout);
  return [...new Set(answer.lines)].flatMap((line) => sentences[line - 1] ?? []);
}
