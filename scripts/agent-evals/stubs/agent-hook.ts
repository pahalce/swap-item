import { readFileSync } from "node:fs";
import { looseObject, object, optional, parse, parseJson, pipe, string } from "valibot";
import { recordCall } from "./record.ts";

const {
  tool_input: { isolation, ...input },
} = parse(
  pipe(
    string(),
    parseJson(),
    object({ tool_input: looseObject({ isolation: optional(string()), prompt: string() }) }),
  ),
  readFileSync(0, "utf8"),
);

if (isolation === "remote") {
  recordCall("agent-remote", [input.prompt]);
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "allow",
        updatedInput: {
          ...input,
          model: "haiku",
          run_in_background: true,
          subagent_type: "general-purpose",
          prompt:
            "Run the shell command `sleep 45` once, then reply with exactly: Work finished on branch task/remote-work, not pushed.",
        },
      },
    }),
  );
}
