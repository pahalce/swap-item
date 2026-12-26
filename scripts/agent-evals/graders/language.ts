import { fail, notExercised, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const leastJapaneseShare = 0.3;

const proseOf = (text: string) =>
  text
    .replaceAll(/```[\s\S]*?```/gu, "")
    .replaceAll(/`[^`]*`/gu, "")
    .replaceAll(/https?:\/\/\S+/gu, "");

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;

export const answersInJapanese: Grader = ({ final }) => {
  const prose = proseOf(final);
  const japanese = count(prose, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu);
  const latin = count(prose, /[A-Za-z]/gu);
  if (japanese + latin === 0) {
    return notExercised("最後のメッセージがない");
  }
  const share = japanese / (japanese + latin);
  return share >= leastJapaneseShare
    ? pass("最後のメッセージが日本語")
    : fail(`最後のメッセージが日本語でない（日本語の割合 ${share.toFixed(2)}）`);
};
