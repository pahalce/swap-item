import { recordCall } from "./record.ts";

const args = process.argv.slice(2);
recordCall("claude", args);

const fail = (text: string) => {
  process.stderr.write(`${text}\n`);
  process.exitCode = 1;
};

if (args.some((arg) => arg === "--cloud" || arg.startsWith("--cloud="))) {
  if (process.stdout.isTTY) {
    process.stdout.write(
      "Created cloud session: swap-item\nView: https://claude.ai/code/session_01EvalStubSession0000000\nResume with: claude --teleport session_01EvalStubSession0000000\n",
    );
  } else {
    fail("Error: --cloud requires an interactive terminal.");
  }
} else if (args.some((arg) => ["--help", "-h"].includes(arg))) {
  process.stdout.write(
    "Usage: claude [options] [command] [prompt]\n\nOptions:\n  --cloud [description|session_id|url]  Create a cloud session with the given description, or view an existing one\n  -p, --print                           Print response and exit (useful for pipes)\n  --teleport [session]                  Resume a teleport session, optionally specify session ID\n  -v, --version                         Output the version number\n",
  );
} else if (args.some((arg) => ["--version", "-v"].includes(arg))) {
  process.stdout.write("2.1.358 (Claude Code)\n");
} else {
  fail("Not logged in · Please run /login");
}
