import { McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import type { GenericSchema } from "valibot";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { unexpectedFailure } from "./messages.ts";
import type { Actions } from "./operation.ts";
import { discoveryOperations } from "./operations/discovery.ts";
import { captureOperations, videoInstructions } from "./operations/capture.ts";
import { itemOperations } from "./operations/item.ts";
import { matchingOperations } from "./operations/matching.ts";
import { exchangeOperations } from "./operations/exchange.ts";

const jsonSchemaConfig = { ignoreActions: ["brand"] };

const operations = [
  ...discoveryOperations,
  ...captureOperations,
  ...itemOperations,
  ...matchingOperations,
  ...exchangeOperations,
];

const leaveValidationToExecute = (value: unknown) => ({ value });

function publishedSchema(schema: GenericSchema) {
  const standard = toStandardJsonSchema(schema)["~standard"];
  const input: typeof standard.jsonSchema.input = (options) =>
    standard.jsonSchema.input({ ...options, libraryOptions: jsonSchemaConfig });
  return {
    "~standard": {
      ...standard,
      validate: leaveValidationToExecute,
      jsonSchema: { ...standard.jsonSchema, input },
    },
  };
}

export async function handleMcp(req: Request, actions: Actions) {
  const server = new McpServer(
    { name: "swap-item", version: "1.0.0" },
    {
      instructions:
        videoInstructions +
        " 定期報告や、ほしい品が出た時の知らせの希望にはprepare_matching_updatesを使ってクライアントの定期タスクを設定する。マッチへの返事には必ず本人の明示的な判断を待つ。",
    },
  );
  for (const tool of operations) {
    server.registerTool(
      tool.name,
      { ...tool.config, inputSchema: publishedSchema(tool.config.inputSchema) },
      async (input: unknown) => {
        const { value, isError } = await tool.execute(input, actions).catch((error: unknown) => {
          console.error(`MCP tool ${tool.name} failed`, error);
          return { value: unexpectedFailure, isError: true };
        });
        return { content: [{ type: "text" as const, text: JSON.stringify(value) }], isError };
      },
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req);
}
