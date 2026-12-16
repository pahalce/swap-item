import { McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { strictObject } from "valibot";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { describeItem } from "./messages.ts";
import type { Item } from "../../modules/item/domain.ts";

export async function readInventory(request: Request, inventory: () => Promise<Array<Item>>) {
  const server = new McpServer({ name: "swap-item", version: "1.0.0" });
  server.registerTool(
    "list_items",
    {
      description: "自分の商品一覧を取得します。",
      annotations: { readOnlyHint: true },
      inputSchema: toStandardJsonSchema(strictObject({})),
    },
    async () => ({
      content: [{ type: "text", text: JSON.stringify((await inventory()).map(describeItem)) }],
    }),
  );
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
