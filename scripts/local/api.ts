// AIの役として、利用者の鍵でWorkerの操作（POST /api/<ツール名>）を呼ぶ。
// request を差し替えると、同じ呼び方でプロセス内のWorkerにも起動中の pnpm dev にも送れる。
import { parse } from "valibot";
import type { GenericSchema, InferOutput } from "valibot";

import { STATE_DIRECTORY } from "./bindings.ts";

// pnpm local が用意する利用者の鍵。D1にはダイジェストしか残らないため、D1と同じ場所に控える。
export const KEY_FILE = STATE_DIRECTORY + "/developer-key";

type Request = (path: string, init: RequestInit) => Response | Promise<Response>;

export function connect(request: Request, key: string) {
  async function send(tool: string, input: object = {}) {
    return request("/api/" + tool, {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }
  // 失敗を想定しない呼び出し。応答を schema で検証して返し、失敗したらツール名と応答を添えて止める。
  async function call<T extends GenericSchema>(
    tool: string,
    schema: T,
    input: object = {},
  ): Promise<InferOutput<T>> {
    const response = await send(tool, input);
    if (!response.ok) {
      throw new Error(`${tool}: ${response.status} ${await response.text()}`);
    }
    return parse(schema, await response.json());
  }
  return { send, call };
}
export type Api = ReturnType<typeof connect>;
