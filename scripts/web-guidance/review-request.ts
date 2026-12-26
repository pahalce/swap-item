import { array, boolean, object, string } from "valibot";
import type { InferOutput } from "valibot";

export const requestSchema = object({ lines: array(string()), awaitingFixes: boolean() });
export type ReviewRequest = InferOutput<typeof requestSchema>;

const worthReviewing = 10;

const fileOf = (line: string) => line.slice(0, line.indexOf(":"));

export function changedLinesIn(diff: string): Array<string> {
  return diff.split(/^diff --git /m).flatMap((section) => {
    const [header = "", ...hunks] = section.split(/^@@ .*$/m);
    const file = /^\+\+\+ b\/(.*)$/m.exec(header)?.[1] ?? /^--- a\/(.*)$/m.exec(header)?.[1];
    return file
      ? hunks.flatMap((hunk) =>
          hunk
            .split("\n")
            .filter((line) => /^[-+].*\S/.test(line))
            .map((line) => `${file}:${line}`),
        )
      : [];
  });
}

export function nextRequest(
  lines: ReadonlyArray<string>,
  previous: ReviewRequest | null,
  continuing: boolean,
): { request: ReviewRequest; reason: string | null } | null {
  if (continuing && previous?.awaitingFixes) {
    return { request: { lines: [...lines], awaitingFixes: false }, reason: null };
  }
  const known = new Set(previous?.lines);
  const fresh = lines.filter((line) => !known.has(line));
  if (fresh.length < worthReviewing) {
    return null;
  }
  const files = [...new Set(fresh.map(fileOf))];
  return {
    request: { lines: [...lines], awaitingFixes: true },
    reason: [
      "画面か配信ヘッダーの変更が、まだWeb標準の観点でレビューされていません。",
      ".agents/skills/web-guidance-review/SKILL.md を読み、その手順で次のファイルの差分をレビューしてください。",
      "この差分が起こした問題は直し、ほかの指摘は利用者に伝えてください。コードの変更を頼まれていない時は、直さずに指摘だけを伝えてください。",
      "この作業ですでに同じ差分をレビューした時や、利用者がレビューを止めている時は、レビューせず、その旨だけを伝えてください。",
      ...files.map((file) => `- ${file}`),
    ].join("\n"),
  };
}
