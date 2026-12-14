import type { GenericSchema, InferOutput } from "valibot";
import { getDotPath, safeParse } from "valibot";
import type { captureActions } from "../../modules/capture/application.ts";
import type { itemActions } from "../../modules/item/application.ts";
import type { exchangeActions } from "../../modules/exchange/application.ts";
import type { discoveryActions } from "../../modules/discovery/application.ts";
import type { Digest, Result } from "../../modules/shared/domain.ts";
import { errorMessages } from "./messages.ts";
import type { ErrorCode } from "./messages.ts";
import type { MatchingReport } from "../../modules/matching/domain.ts";

type Items = ReturnType<typeof itemActions>;
type Capture = ReturnType<ReturnType<typeof captureActions>["forKey"]>;
export type Actions = ReturnType<typeof discoveryActions> &
  Omit<Items, "register"> &
  ReturnType<typeof exchangeActions> &
  Omit<Capture, "confirm"> & {
    origin: string;
    confirm: (
      captureId: Digest,
      confirmationId: string,
    ) => Promise<Awaited<ReturnType<Items["register"]>> | Result<never, "stale_confirmation">>;
    report: () => Promise<MatchingReport | null>;
  };
export function operation<T extends GenericSchema>(
  name: string,
  config: {
    description: string;
    inputSchema: T;
    annotations: {
      readOnlyHint: boolean;
      destructiveHint?: boolean;
      idempotentHint?: boolean;
      openWorldHint: boolean;
    };
  },
  run: (input: InferOutput<T>, actions: Actions) => Promise<Result<object, ErrorCode>>,
) {
  return {
    name,
    config,
    async execute(input: unknown, actions: Actions) {
      const parsed = safeParse(config.inputSchema, input);
      if (!parsed.success) {
        // Name the field and limit so an agent can fix its arguments in one retry.
        const issues = parsed.issues.map(
          (issue) => `${getDotPath(issue) ?? "(入力全体)"}: ${issue.message}`,
        );
        return { value: `入力形式を確認してください。${issues.join(" / ")}`, isError: true };
      }
      const result = await run(parsed.output, actions);
      return result.ok
        ? { value: result.value, isError: false }
        : { value: errorMessages[result.error], isError: true };
    },
  };
}
