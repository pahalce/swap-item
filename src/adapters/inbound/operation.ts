import type { GenericSchema, InferOutput } from "valibot";
import { getDotPath, safeParse } from "valibot";
import type { captureActions } from "../../modules/capture/application.ts";
import type { itemActions } from "../../modules/item/application.ts";
import type { exchangeActions } from "../../modules/exchange/application.ts";
import type { discoveryActions } from "../../modules/discovery/application.ts";
import type { OwnerChoice } from "../../modules/item/domain.ts";
import { ok } from "../../modules/shared/domain.ts";
import type { Digest, Result } from "../../modules/shared/domain.ts";
import { describeSteps, errorMessages } from "./messages.ts";
import type { ErrorCode } from "./messages.ts";
import type { Progress } from "../../modules/matching/domain.ts";

type Items = ReturnType<typeof itemActions>;
type Capture = ReturnType<ReturnType<typeof captureActions>["forOwner"]>;
export type Actions = ReturnType<typeof discoveryActions> &
  Omit<Items, "register"> &
  ReturnType<typeof exchangeActions> &
  Omit<Capture, "confirm"> & {
    origin: string;
    confirm: (
      captureId: Digest,
      confirmationId: string,
      choice: OwnerChoice,
    ) => ReturnType<Items["register"]>;
    progress: () => Promise<Progress>;
  };

export async function withNextSteps<T extends object, E>(actions: Actions, result: Result<T, E>) {
  if (!result.ok) {
    return result;
  }
  const progress = await actions.progress().catch((error: unknown) => {
    console.error("Next steps unavailable", error);
    return null;
  });
  return ok({
    ...result.value,
    ...(progress && { nextSteps: describeSteps(progress.steps, actions.origin) }),
  });
}

export function operation<T extends GenericSchema>(
  name: string,
  config: {
    description: string;
    inputSchema: T;
    annotations: {
      readOnlyHint: boolean;
      destructiveHint?: boolean;
      idempotentHint?: boolean;
    };
  },
  run: (input: InferOutput<T>, actions: Actions) => Promise<Result<object, ErrorCode>>,
) {
  return {
    name,
    config: { ...config, annotations: { ...config.annotations, openWorldHint: false } },
    async execute(input: unknown, actions: Actions) {
      const parsed = safeParse(config.inputSchema, input);
      if (!parsed.success) {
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
