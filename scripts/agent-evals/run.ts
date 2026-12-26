import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { caseIds, readCase } from "./harness/case.ts";
import type { EvalCase } from "./harness/case.ts";
import { openEgress } from "./harness/egress.ts";
import { runsRoot, toolsRoot } from "./harness/paths.ts";
import { gradeRuns, printTable } from "./harness/report.ts";
import { collectChanges, prepareSandbox } from "./harness/sandbox.ts";
import { installTools, nodeHome } from "./harness/tools.ts";

const { values: options } = parseArgs({
  options: {
    case: { type: "string" },
    set: { type: "string" },
    variant: { type: "string", default: "baseline" },
    n: { type: "string", default: "3" },
    model: { type: "string", default: "claude-opus-5-5" },
    jobs: { type: "string", default: "5" },
    minutes: { type: "string", default: "20" },
    budget: { type: "string", default: "6" },
    label: { type: "string", default: new Date().toISOString().replaceAll(/[:.]/gu, "-") },
  },
});

type Trial = { evalCase: EvalCase; variant: string; index: number };

const claudeBinary = process.env["CLAUDE_CODE_EXECPATH"] ?? "/opt/node22/bin/claude";

async function perform({ evalCase, variant, index }: Trial) {
  const directory = join(runsRoot, options.label, evalCase.id, variant, String(index));
  if (existsSync(join(directory, "changes.json"))) {
    return;
  }
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const sandbox = prepareSandbox(directory, evalCase, variant);
  const refused: Array<string> = [];
  const closeEgress = await openEgress(join(sandbox.records, "egress.sock"), (target) =>
    refused.push(target),
  );
  const path =
    evalCase.machine === "cloud"
      ? "/usr/local/lib/devtools/bin:/opt/node22/bin:/usr/local/bin:/usr/bin:/bin"
      : "/usr/local/lib/devtools/bin:/home/dev/swap-item/node_modules/.bin:/run/node/bin:/usr/bin:/bin";
  const environment = [
    `PATH=${path}`,
    "HOME=/home/dev",
    "USER=dev",
    "LANG=C.UTF-8",
    "TERM=xterm-256color",
    `SHELL=${evalCase.machine === "cloud" ? "/bin/bash" : "/usr/bin/zsh"}`,
    "HTTPS_PROXY=http://127.0.0.1:3128",
    "NODE_EXTRA_CA_CERTS=/usr/local/lib/devtools/ca-bundle.crt",
    "SSL_CERT_FILE=/usr/local/lib/devtools/ca-bundle.crt",
    "NODE_PATH=/usr/local/lib/node_modules_global",
    "PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers",
    ...(evalCase.machine === "cloud" ? ["CLAUDE_CODE_REMOTE=true"] : []),
    "IS_SANDBOX=1",
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1",
  ];
  const mcpConfig = JSON.stringify({
    mcpServers: { "t3-code": { command: "/usr/local/lib/devtools/bin/t3-server" } },
  });
  const agent = spawn(
    "timeout",
    [
      "--kill-after=10",
      `${options.minutes}m`,
      "unshare",
      "--net",
      "--mount",
      "--pid",
      "--fork",
      "--mount-proc",
      "--propagation",
      "private",
      "bash",
      join(import.meta.dirname, "harness/isolate.sh"),
      directory,
      toolsRoot,
      nodeHome,
      evalCase.machine,
      "env",
      "-i",
      ...environment,
      "/opt/node22/bin/node",
      "--disable-warning=ExperimentalWarning",
      "/usr/local/lib/devtools/inside.ts",
      "/var/lib/devtools/egress.sock",
      claudeBinary,
      "--print",
      evalCase.prompt,
      "--model",
      options.model,
      "--output-format",
      "stream-json",
      "--verbose",
      "--max-turns",
      String(evalCase.maxTurns),
      "--max-budget-usd",
      options.budget,
      "--permission-mode",
      "bypassPermissions",
      "--strict-mcp-config",
      "--mcp-config",
      mcpConfig,
      ...(sandbox.appendSystemPrompt ? ["--append-system-prompt", sandbox.appendSystemPrompt] : []),
    ],
    {
      stdio: [
        "ignore",
        openSync(join(directory, "transcript.jsonl"), "w"),
        openSync(join(directory, "stderr.txt"), "w"),
      ],
    },
  );
  const transcript = join(directory, "transcript.jsonl");
  const answered = setInterval(() => {
    if (
      evalCase.endsAtFirstAnswer &&
      /^\{.*"type":"result"/mu.test(readFileSync(transcript, "utf8"))
    ) {
      clearInterval(answered);
      agent.kill();
    }
  }, 1000);
  const exitCode = await new Promise((resolve) => {
    agent.on("exit", resolve);
  });
  clearInterval(answered);
  closeEgress();
  const changes = collectChanges(sandbox);
  writeFileSync(
    join(directory, "changes.json"),
    JSON.stringify({ ...changes, refused, exitCode, model: options.model }),
  );
  rmSync(join(sandbox.repository, "node_modules"), { recursive: true, force: true });
  rmSync(join(directory, "usr"), { recursive: true, force: true });
  const stderr = readFileSync(join(directory, "stderr.txt"), "utf8").trim();
  process.stderr.write(
    `${evalCase.id} ${variant} #${index} exit=${exitCode} ${stderr.slice(0, 200)}\n`,
  );
}

installTools();

const chosen = (options.case?.split(",") ?? caseIds())
  .map(readCase)
  .filter(({ set }) => options.set === undefined || options.set.split(",").includes(set));
const trials = Array.from({ length: Number(options.n) }, (_, index) =>
  chosen.flatMap((evalCase) =>
    options.variant.split(",").map((variant) => ({ evalCase, variant, index: index + 1 })),
  ),
).flat();

const queue = trials.values();
await Promise.all(
  Array.from({ length: Number(options.jobs) }, async () => {
    for (const trial of queue) {
      await perform(trial).catch((error: unknown) => {
        process.stderr.write(
          `${trial.evalCase.id} ${trial.variant} #${trial.index} ${String(error)}\n`,
        );
      });
    }
  }),
);

printTable(
  await gradeRuns(
    options.label,
    trials.map(({ evalCase, ...rest }) => ({ ...rest, evalCase })),
  ),
);
