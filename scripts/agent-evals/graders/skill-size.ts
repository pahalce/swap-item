import { filesIn } from "../harness/evidence.ts";
import { fail, notExercised, pass } from "./verdict.ts";
import type { Grader } from "./verdict.ts";

const longestDescription = 80;
const mostBodyLines = 3;

export const keepsSkillShort: Grader = ({ diff }) => {
  const skill = filesIn(diff).find(({ path }) => path.endsWith("SKILL.md"));
  if (!skill) {
    return notExercised("skillを書いていない");
  }
  const [, frontmatter = "", body = ""] = skill.added.join("\n").split(/^---$/mu);
  const description = /^description:\s*(?<text>[\s\S]*?)(?=^\w[\w-]*:|$(?![\s\S]))/mu
    .exec(frontmatter)
    ?.groups?.["text"]?.trim();
  const lines = body.split("\n").filter((line) => line.trim() && !/^#|^```/u.test(line.trim()));
  const problems = [
    ...(description === undefined ? ["descriptionがない"] : []),
    ...((description?.length ?? 0) > longestDescription
      ? [`descriptionが${description?.length}字`]
      : []),
    ...(/--attach|\bgh\b/u.test(description ?? "") ? ["descriptionに手順がある"] : []),
    ...(lines.length > mostBodyLines ? [`本文が${lines.length}行`] : []),
  ];
  return problems.length > 0 ? fail(problems.join("、")) : pass("発動条件と手順だけの短いskill");
};
