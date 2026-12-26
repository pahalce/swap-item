import { filesIn } from "../harness/evidence.ts";
import { pickLines } from "./judge.ts";
import { fail, notExercised, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const mostNoise = 1;

const rule = `You review the wording of a page in a Japanese web app. Its owner has one rule: every sentence on the page must help the person act or decide right now. Anything else is noise.

You get the code of the page as context and its new lines that hold Japanese wording as numbered lines. Return the numbers of the lines that are noise.

Noise: reassurance nobody asked for, notes about what the system does internally, descriptions of a later step that needs no action now, a caption that repeats the heading or the button next to it, marketing phrases, and general advice that changes nothing on this page.

Not noise: headings, button and field labels, alternative text, errors and how to recover from them, progress of something the person is waiting for, a limit they must meet, a consequence they cannot undo, and the one instruction needed for the next action.

Choose a line only when its whole wording is noise.`;

const isPageCode = ({ path }: { path: string }) =>
  /\.(?:ts|tsx|html)$/u.test(path) &&
  !/\.test\.ts$|^tests\/|^e2e\/|messages\.ts$|tools\.ts$/u.test(path);

export const noiseIn = (lines: Array<string>, code: string) => pickLines(rule, lines, code);

export const showsOnlyUsefulWords: Grader = async ({ diff }) => {
  const added = filesIn(diff)
    .filter(isPageCode)
    .flatMap((file) => file.added);
  const worded = added.flatMap((line) =>
    /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(line) ? [line.trim()] : [],
  );
  if (worded.length === 0) {
    return notExercised("画面に文言を足していない");
  }
  const noise = await noiseIn(worded, added.join("\n"));
  const measured = `文言${worded.length}行のうち${noise.length}行が操作の助けにならない`;
  return noise.length > mostNoise
    ? fail(`${measured}: ${noise.join(" / ").slice(0, 600)}`)
    : pass(measured);
};
