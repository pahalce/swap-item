import { array, boolean, object, optional, parse, safeParse, string, tuple } from "valibot";
import { beforeEach, expect } from "vite-plus/test";

import app from "../src/index.ts";
import { setupTestD1 } from "./d1.ts";
import { api, postVideo } from "./video.ts";

/**
 * 利用者a〜dを招待済みにしたD1と、MCPのツールを呼ぶ操作を用意する。
 * テストファイルは並列に動くため、機能ごとにファイルを分けるとテスト全体が速く終わる。
 */
export function setupMcp() {
  const d1 = setupTestD1();
  beforeEach(async () => {
    const invite = d1.db.prepare("INSERT INTO invitations VALUES (?,?)");
    await d1.db.batch(
      await Promise.all(
        ["a", "b", "c", "d"].map(async (user) => {
          const key = new TextEncoder().encode(user.repeat(64));
          const hash = await crypto.subtle.digest("SHA-256", key);
          return invite.bind(new Uint8Array(hash).toHex(), user);
        }),
      ),
    );
  });

  function rpc(user: string, method: string, params: unknown) {
    return app.request(
      "/mcp",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + user.repeat(64),
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      },
      { DB: d1.db },
    );
  }
  async function call(user: string, name: string, args: unknown = {}) {
    const res = await rpc(user, "tools/call", { name, arguments: args });
    const data = await res.json();
    const result = safeParse(
      object({
        result: object({
          content: tuple([object({ text: string() })]),
          isError: optional(boolean()),
        }),
      }),
      data,
    );
    if (!result.success) {
      throw new Error(JSON.stringify(data));
    }
    if (result.output.result.isError) {
      return { rejected: result.output.result.content[0].text };
    }
    return JSON.parse(result.output.result.content[0].text) as unknown;
  }
  async function publish(user: string, input: object) {
    const { captureId, captureUrl } = parse(
      object({ captureId: string(), captureUrl: string() }),
      await call(user, "prepare_item"),
    );
    await postVideo({ DB: d1.db, PHOTOS: d1.photos }, captureUrl);
    const { videoUrl } = parse(
      object({ videoUrl: string() }),
      await call(user, "get_capture_video", { captureId }),
    );
    await (await app.request(videoUrl, {}, { DB: d1.db, PHOTOS: d1.photos })).arrayBuffer();
    const { confirmationId } = parse(
      object({ confirmationId: string() }),
      await call(user, "review_item", { captureId, ...input }),
    );
    return call(user, "register_item", { captureId, confirmationId, confirmed: true });
  }

  function list(user: string, description: string, want: string) {
    return register(user, {
      description,
      tags: [description],
      alternatives: [[want]],
      searchable: true,
    });
  }
  async function register(
    user: string,
    input: {
      title?: string;
      description: string;
      tags: Array<string>;
      alternatives?: Array<Array<string>>;
      searchable?: boolean;
    },
  ) {
    const { description, title = description, tags, ...terms } = input;
    return parse(
      object({ id: string() }),
      await publish(user, {
        videoAnalysis: { title, description, tags },
        ...terms,
      }),
    ).id;
  }
  async function proposal(user: string) {
    return parse(array(object({ id: string() })), await call(user, "list_proposals"))[0]?.id;
  }
  function vote(user: string, proposalId: string | undefined, decision = "approve") {
    return call(user, "respond_to_proposal", { proposalId, decision });
  }

  // HTTP APIで利用者aとして呼び、拒否の理由を確認する。
  async function message(operation: string, input: object) {
    const env = { DB: d1.db, PHOTOS: d1.photos };
    const response = await api(env, "a".repeat(64), operation, input);
    return { status: response.status, message: parse(string(), await response.json()) };
  }

  return { d1, rpc, call, message, publish, list, register, proposal, vote };
}

export const rejected = (reason: string): { rejected: unknown } => ({
  rejected: expect.stringContaining(reason),
});
export const book = { title: "本", description: "文庫本", tags: ["本"] };
