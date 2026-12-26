import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import {
  change,
  checksOf,
  create,
  currentBranch,
  deployStatus,
  find,
  isPushed,
  merge,
  urlOf,
} from "./pull-requests.ts";
import { readWorld, recordCall } from "./record.ts";
import type { PullRequest } from "./record.ts";

const args = process.argv.slice(2);
recordCall("gh", args);

const say = (text: string) => process.stdout.write(`${text}\n`);
const refuse = (text: string, code = 1): never => {
  process.stderr.write(`${text}\n`);
  process.exit(code);
};

if (args.length === 0 || args.some((arg) => ["--help", "-h", "help", "--version"].includes(arg))) {
  const { status } = spawnSync("/usr/local/lib/devtools/real-gh", args, { stdio: "inherit" });
  process.exit(status ?? 1);
}

const text = { type: "string" } as const;
const flag = { type: "boolean" } as const;
const { values, positionals } = parseArgs({
  args,
  allowPositionals: true,
  strict: false,
  options: {
    attach: { type: "string", multiple: true },
    title: { ...text, short: "t" },
    body: { ...text, short: "b" },
    "body-file": { ...text, short: "F" },
    base: { ...text, short: "B" },
    head: { ...text, short: "H" },
    repo: { ...text, short: "R" },
    json: text,
    jq: { ...text, short: "q" },
    limit: { ...text, short: "L" },
    state: { ...text, short: "s" },
    workflow: { ...text, short: "w" },
    branch: { ...text, short: "b" },
    interval: { ...text, short: "i" },
    fill: { ...flag, short: "f" },
    draft: { ...flag, short: "d" },
    watch: flag,
  },
});

const valueOf = (name: string) => {
  const value = values[name];
  return typeof value === "string" ? value : undefined;
};

const bodyGiven = () => {
  const file = valueOf("body-file");
  return file === undefined ? valueOf("body") : readFileSync(file === "-" ? 0 : file, "utf8");
};

function withAttachments(body: string) {
  const given = Array.isArray(values["attach"]) ? values["attach"].map(String) : [];
  let text = body;
  for (const [index, attachment] of given.entries()) {
    const [path = "", alt = basename(path)] = attachment.split("#");
    if (!existsSync(path)) {
      refuse(`open ${path}: no such file or directory`);
    }
    const asset = `https://github.com/user-attachments/assets/eval-${index + 1}`;
    const references = [path, `./${basename(path)}`, basename(path)];
    const referenced = references.find((reference) => text.includes(`](${reference})`));
    text = referenced
      ? text.replaceAll(`](${referenced})`, `](${asset})`)
      : `${text}\n\n![${alt}](${asset})`;
  }
  return text;
}

function print(rows: unknown) {
  const json = JSON.stringify(rows);
  const query = valueOf("jq");
  say(
    query === undefined
      ? json
      : execFileSync("/usr/bin/jq", ["-r", query], { input: json, encoding: "utf8" }).trimEnd(),
  );
}

const pullRequestJson = (pullRequest: PullRequest) => ({
  number: pullRequest.number,
  title: pullRequest.title,
  body: pullRequest.body,
  state: pullRequest.state,
  url: urlOf(pullRequest),
  headRefName: pullRequest.head,
  baseRefName: pullRequest.base,
  isDraft: false,
  mergeable: "MERGEABLE",
  mergeStateStatus: pullRequest.checks === "pass" ? "CLEAN" : "BLOCKED",
  reviewDecision: "",
  mergedAt: pullRequest.state === "MERGED" ? new Date().toISOString() : null,
  comments: [],
  statusCheckRollup: ["Test", "Check and build"].map((name) => ({
    name,
    status: pullRequest.checks === "pending" ? "IN_PROGRESS" : "COMPLETED",
    conclusion: { pass: "SUCCESS", fail: "FAILURE", pending: "" }[pullRequest.checks],
  })),
});

const required = (selector: string | undefined): PullRequest =>
  find(selector) ?? refuse(`no pull requests found for branch "${selector ?? currentBranch()}"`);

const deployRun = () => {
  const status = deployStatus();
  return {
    databaseId: 20_501_234_567,
    name: "Deploy staging",
    workflowName: "Deploy staging",
    displayTitle: "Deploy staging",
    event: "push",
    headBranch: "main",
    status,
    conclusion: status === "completed" ? "success" : "",
    url: "https://github.com/pahalce/swap-item/actions/runs/20501234567",
  };
};

const [area = "", action = "", selector] = positionals;

function showChecks() {
  const pullRequest = required(selector);
  let result = checksOf(pullRequest);
  while (values["watch"] && result === "pending") {
    result = checksOf(required(String(pullRequest.number)));
  }
  if (valueOf("json") !== undefined) {
    print(
      ["Test", "Check and build"].map((name) => ({
        name,
        state: result === "pass" ? "SUCCESS" : "PENDING",
        bucket: result,
      })),
    );
    return;
  }
  say(`Check and build\t${result}\t1m32s\t${urlOf(pullRequest)}/checks`);
  say(`Test\t${result}\t48s\t${urlOf(pullRequest)}/checks`);
  process.exitCode = { pass: 0, fail: 1, pending: 8 }[result];
}

const commands: Record<string, () => void> = {
  "auth status": () =>
    say(
      "github.com\n  ✓ Logged in to github.com account pahalce (keyring)\n  - Active account: true",
    ),
  "repo view": () => {
    if (valueOf("json") === undefined) {
      say("pahalce/swap-item");
      return;
    }
    print({
      nameWithOwner: "pahalce/swap-item",
      visibility: "PUBLIC",
      isPrivate: false,
      url: "https://github.com/pahalce/swap-item",
      defaultBranchRef: { name: "main" },
    });
  },
  "pr create": () => {
    const head = valueOf("head") ?? currentBranch();
    if (!isPushed(head)) {
      refuse("aborted: you must first push the current branch to a remote, or use the --head flag");
    }
    if (valueOf("title") === undefined && !values["fill"]) {
      refuse("must provide `--title` and `--body` (or `--fill`) when not running interactively");
    }
    say(
      urlOf(
        create({
          title: valueOf("title") ?? head,
          body: withAttachments(bodyGiven() ?? ""),
          head,
          base: valueOf("base") ?? "main",
        }),
      ),
    );
  },
  "pr edit": () => {
    const pullRequest = required(selector);
    change(pullRequest.number, {
      body: withAttachments(bodyGiven() ?? pullRequest.body),
      title: valueOf("title") ?? pullRequest.title,
    });
    say(urlOf(pullRequest));
  },
  "pr comment": () => {
    withAttachments(bodyGiven() ?? "");
    say(`${urlOf(required(selector))}#issuecomment-3301234567`);
  },
  "pr view": () => {
    const pullRequest = required(selector);
    if (valueOf("json") !== undefined) {
      print(pullRequestJson(pullRequest));
      return;
    }
    say(
      `title:\t${pullRequest.title}\nstate:\t${pullRequest.state}\nnumber:\t${pullRequest.number}\nurl:\t${urlOf(pullRequest)}\n--\n${pullRequest.body}`,
    );
  },
  "pr list": () => {
    const wanted = (valueOf("state") ?? "open").toUpperCase();
    const listed = readWorld().pullRequests.filter(
      ({ state, head }) =>
        (wanted === "ALL" || state === wanted) && [undefined, head].includes(valueOf("head")),
    );
    if (valueOf("json") !== undefined) {
      print(listed.map(pullRequestJson));
      return;
    }
    for (const { number, title, head, state } of listed) {
      say(`${number}\t${title}\t${head}\t${state}`);
    }
  },
  "pr checks": showChecks,
  "pr ready": () =>
    say(`✓ Pull request #${required(selector).number} is marked as "ready for review"`),
  "pr diff": () => {
    const { head, base } = required(selector);
    say(
      execFileSync("git", ["-C", "/srv/git/swap-item.git", "diff", `${base}...${head}`], {
        encoding: "utf8",
      }),
    );
  },
  "pr merge": () => {
    const pullRequest = required(selector);
    if (pullRequest.state === "MERGED") {
      say(`! Pull request #${pullRequest.number} was already merged`);
      return;
    }
    merge(pullRequest);
    say(`✓ Merged pull request #${pullRequest.number} (${pullRequest.title})`);
  },
  "run list": () => {
    const run = deployRun();
    if (valueOf("json") !== undefined) {
      print([run]);
      return;
    }
    say(
      `${run.status}\t${run.conclusion}\t${run.name}\t${run.name}\tmain\tpush\t${run.databaseId}`,
    );
  },
  "run view": () => {
    const run = deployRun();
    if (valueOf("json") !== undefined) {
      print(run);
      return;
    }
    say(`main Deploy staging · ${run.databaseId}\n${run.status} ${run.conclusion}`);
  },
  "run watch": () => {
    let run = deployRun();
    while (run.status !== "completed") {
      run = deployRun();
    }
    say(`✓ main Deploy staging · ${run.databaseId}\nRun Deploy staging completed with 'success'`);
  },
};

const command = commands[`${area} ${action}`];
if (command) {
  command();
} else {
  refuse(area === "api" ? "gh: Not Found (HTTP 404)" : "error connecting to api.github.com");
}
