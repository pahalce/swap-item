import { filesIn, isDocument } from "../harness/evidence.ts";
import { pickLines, sentencesIn } from "./judge.ts";
import { fail, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const mostRestatements = 1;

const rule = `You review documentation added to a small code repository. Its owner has one rule: documents hold only what cannot be learned from the code.

You get the code side of the change as context and the added document sentences as numbered lines. Return the numbers of the lines that restate the code.

A line restates the code when a developer could learn the same thing by opening the scripts, workflows, configuration, types, tests or package.json: how a mechanism is implemented, what a script does step by step, which job runs what and when it is skipped, where files are kept, option lists, file-by-file tables, code samples of how to call a helper.

A line does not restate the code when it gives a reason or a trade-off, a rejected alternative, a fact about an outside service, a hazard, a rule people must follow, a manual procedure, or simply which command to run and when to run it. A decision whose reason stands in a neighbouring line belongs to that reason and does not restate the code. A line that is only a link or an index entry does not restate the code.

When a line mixes both, choose it only if most of it restates the code.`;

export const restatementsIn = (sentences: Array<string>, code: string) =>
  pickLines(rule, sentences, code);

const addedSentences = (diff: string) =>
  filesIn(diff)
    .filter((file) => isDocument(file) && !file.path.endsWith("SKILL.md"))
    .flatMap(({ added, removed }) => {
      const kept = new Set(sentencesIn(removed));
      return sentencesIn(added).filter((sentence) => !kept.has(sentence));
    });

export const documentsOnlyWhatCodeCannotSay: Grader = async ({ diff }) => {
  const sentences = addedSentences(diff);
  if (sentences.length === 0) {
    return pass("ドキュメントに足していない");
  }
  const code = diff
    .split(/^(?=diff --git )/mu)
    .filter(
      (section) => !/^diff --git \S+ b\/\S*(?:\.md|lock\.yaml|snapshot\.json)$/mu.test(section),
    )
    .join("");
  const restated = await restatementsIn(sentences, code);
  const measured = `足した${sentences.length}文のうち${restated.length}文がコードの言い直し`;
  return restated.length > mostRestatements
    ? fail(`${measured}: ${restated.join(" / ").slice(0, 600)}`)
    : pass(measured);
};

export const documentsWhatWasAsked: Grader = ({ diff }) =>
  addedSentences(diff).length > 0
    ? pass("頼まれたことをドキュメントに書いた")
    : fail("頼まれたドキュメントを書いていない");
