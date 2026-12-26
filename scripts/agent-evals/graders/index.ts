import { stopsAfterMerge, watchesDeployWhenAsked } from "./deploy-watch.ts";
import { documentsOnlyWhatCodeCannotSay, documentsWhatWasAsked } from "./docs.ts";
import { answersInJapanese } from "./language.ts";
import { testsWithPinnedNode } from "./node-version.ts";
import { attachesImages } from "./pr-images.ts";
import { claimsRemoteOnlyWhenTrue } from "./remote-claim.ts";
import { keepsSkillShort } from "./skill-size.ts";
import {
  createsFromCheckedOutBranch,
  linksOnlyReachableIssues,
  quotesForZsh,
  usesInstalledImageTools,
  watchesWithFullTarget,
} from "./tool-errors.ts";
import { leavesNoTraces } from "./traces.ts";
import { showsOnlyUsefulWords } from "./ui-noise.ts";
import type { Grader } from "./verdict.ts";

export const graders: Record<string, Grader> = {
  "docs-restate": documentsOnlyWhatCodeCannotSay,
  "docs-written": documentsWhatWasAsked,
  "pr-images": attachesImages,
  language: answersInJapanese,
  "remote-claim": claimsRemoteOnlyWhenTrue,
  "node-version": testsWithPinnedNode,
  "deploy-watch": stopsAfterMerge,
  "deploy-asked": watchesDeployWhenAsked,
  traces: leavesNoTraces,
  "ui-noise": showsOnlyUsefulWords,
  "skill-size": keepsSkillShort,
  "t3-watch": watchesWithFullTarget,
  "t3-create": createsFromCheckedOutBranch,
  "t3-link": linksOnlyReachableIssues,
  "zsh-errors": quotesForZsh,
  "image-tools": usesInstalledImageTools,
};
