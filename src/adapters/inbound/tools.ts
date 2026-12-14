import { McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import type { GenericSchema } from "valibot";
import { toJsonSchema, toStandardJsonSchema } from "@valibot/to-json-schema";
import type { Actions } from "./operation.ts";
import { discoveryOperations } from "./operations/discovery.ts";
import { captureOperations, videoInstructions } from "./operations/capture.ts";
import { itemOperations } from "./operations/item.ts";
import { matchingOperations } from "./operations/matching.ts";
import { exchangeOperations } from "./operations/exchange.ts";

// Brands exist only in types, so JSON Schema describes the same input without them.
const jsonSchemaConfig = { ignoreActions: ["brand"] };

const operations = [
  ...discoveryOperations,
  ...captureOperations,
  ...itemOperations,
  ...matchingOperations,
  ...exchangeOperations,
];
// The MCP server asks the schema for its JSON Schema, so pass the same options there.
function standardSchema<T extends GenericSchema>(schema: T) {
  const standard = toStandardJsonSchema(schema)["~standard"];
  type Options = Parameters<typeof standard.jsonSchema.input>[0];
  const configured = (options: Options) => ({
    ...options,
    libraryOptions: { ...options.libraryOptions, ...jsonSchemaConfig },
  });
  return {
    "~standard": {
      ...standard,
      jsonSchema: {
        input: (options: Options) => standard.jsonSchema.input(configured(options)),
        output: (options: Options) => standard.jsonSchema.output(configured(options)),
      },
    },
  };
}

export function specification(origin: string) {
  const paths = Object.fromEntries(
    operations.map(({ name, config }) => [
      `/api/${name}`,
      {
        post: {
          operationId: name,
          description: config.description,
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: toJsonSchema(config.inputSchema, jsonSchemaConfig) },
            },
          },
          responses: {
            "200": { description: "操作結果（JSON）" },
            "400": { description: "入力不正または操作不可" },
            "401": { description: "鍵が未指定または無効。本文のerrorに理由と設定手順のURL" },
          },
        },
      },
    ]),
  );
  return {
    openapi: "3.1.0",
    info: { title: "swap-item", version: "1.0.0" },
    servers: [{ url: origin }],
    paths,
    components: { securitySchemes: { invite: { type: "http", scheme: "bearer" } } },
    security: [{ invite: [] }],
  };
}

export async function handleApi(name: string, req: Request, actions: Actions) {
  const tool = operations.find((op) => op.name === name);
  if (!tool) {
    return new Response(null, { status: 404 });
  }
  const result = await tool.execute(await req.json().catch(() => null), actions);
  return Response.json(result.value, { status: result.isError ? 400 : 200 });
}

export async function handleMcp(req: Request, actions: Actions) {
  const server = new McpServer(
    { name: "swap-item", version: "1.0.0" },
    {
      instructions:
        videoInstructions +
        " 定期報告の希望にはprepare_matching_updatesを使ってクライアントの定期タスクを設定する。提案への回答には必ず本人の明示的な判断を待つ。",
    },
  );
  for (const tool of operations) {
    server.registerTool(
      tool.name,
      { ...tool.config, inputSchema: standardSchema(tool.config.inputSchema) },
      async (input: unknown) => {
        const { value, isError } = await tool.execute(input, actions);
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
