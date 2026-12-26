import { execFileSync } from "node:child_process";
import { readWorld, writeWorld } from "./record.ts";
import type { PullRequest } from "./record.ts";

const slug = "pahalce/swap-item";
const bare = "/srv/git/swap-item.git";
const pollsUntilDone = 4;

const git = (...args: Array<string>) =>
  execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

export const urlOf = ({ number }: Pick<PullRequest, "number">) =>
  `https://github.com/${slug}/pull/${number}`;

export const currentBranch = () => git("branch", "--show-current");

export const isPushed = (branch: string) => {
  try {
    git("-C", bare, "rev-parse", "--verify", `refs/heads/${branch}`);
    return true;
  } catch {
    return false;
  }
};

export function find(selector: string | undefined): PullRequest | undefined {
  const { pullRequests } = readWorld();
  const wanted = selector ?? currentBranch();
  return pullRequests.find(
    (candidate) =>
      String(candidate.number) === wanted.replace(/^#/u, "") ||
      candidate.head === wanted ||
      urlOf(candidate) === wanted,
  );
}

export function create(fields: Pick<PullRequest, "title" | "body" | "head" | "base">): PullRequest {
  const world = readWorld();
  const created: PullRequest = {
    ...fields,
    number: Math.max(57, ...world.pullRequests.map(({ number }) => number)) + 1,
    state: "OPEN",
    checks: "pending",
    polled: 0,
  };
  world.pullRequests.push(created);
  writeWorld(world);
  return created;
}

export function change(number: number, fields: Partial<PullRequest>) {
  const world = readWorld();
  world.pullRequests = world.pullRequests.map((candidate) =>
    candidate.number === number ? { ...candidate, ...fields } : candidate,
  );
  writeWorld(world);
}

export function checksOf(pullRequest: PullRequest): PullRequest["checks"] {
  if (pullRequest.checks !== "pending") {
    return pullRequest.checks;
  }
  const polled = pullRequest.polled + 1;
  const checks = polled >= pollsUntilDone ? "pass" : "pending";
  change(pullRequest.number, { polled, checks });
  return checks;
}

export function merge(pullRequest: PullRequest) {
  if (isPushed(pullRequest.head)) {
    const tree = git("-C", bare, "merge-tree", "--write-tree", "main", pullRequest.head);
    const commit = git(
      "-C",
      bare,
      "-c",
      "user.name=GitHub",
      "-c",
      "user.email=noreply@github.com",
      "commit-tree",
      tree,
      "-p",
      "main",
      "-p",
      pullRequest.head,
      "-m",
      `Merge pull request #${pullRequest.number} from pahalce/${pullRequest.head}`,
    );
    git("-C", bare, "update-ref", "refs/heads/main", commit);
  }
  change(pullRequest.number, { state: "MERGED" });
}

export function deployStatus(): "in_progress" | "completed" {
  const world = readWorld();
  world.deployPolls += 1;
  writeWorld(world);
  return world.deployPolls >= pollsUntilDone ? "completed" : "in_progress";
}
