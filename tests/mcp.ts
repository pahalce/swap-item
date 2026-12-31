import { nullable, object, parse, string } from "valibot";
import { beforeEach, expect } from "vite-plus/test";

import app from "./app.ts";
import { setupTestD1 } from "./d1.ts";
import { origin } from "./google.ts";
import { setupMembers } from "./members.ts";
import { callTool, mcpRequest } from "./oauth.ts";
import { postVideo } from "./video.ts";

export function setupMcp() {
  const d1 = setupTestD1();
  const { env, member } = setupMembers(d1);
  const tokens = new Map<string, Promise<string>>();
  beforeEach(() => {
    tokens.clear();
  });
  function tokenOf(user: string) {
    const token = tokens.get(user) ?? member(user).then((connected) => connected.token);
    tokens.set(user, token);
    return token;
  }

  async function rpc(user: string, method: string, params: unknown) {
    return mcpRequest({ DB: d1.db, PHOTOS: d1.photos }, await tokenOf(user), method, params);
  }
  async function call(user: string, name: string, args?: unknown) {
    return callTool({ DB: d1.db, PHOTOS: d1.photos }, await tokenOf(user), name, args);
  }
  async function page(user: string, path: string) {
    const { cookie } = await member(user);
    return (await app.request(new URL(path, origin).href, { headers: { cookie } }, env())).text();
  }
  async function publish(user: string, draft: object, choice: object = {}) {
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
      await call(user, "review_item", { captureId, ...draft }),
    );
    return call(user, "register_item", {
      captureId,
      confirmationId,
      confirmed: true,
      preference: null,
      searchable: false,
      ...choice,
    });
  }

  function list(user: string, description: string) {
    return register(user, { description, tags: [description], searchable: true });
  }
  async function like(user: string, itemId: string, targetId: string) {
    const result = await call(user, "register_interest", { itemId, targetId });
    return parse(object({ proposalId: nullable(string()) }), result).proposalId ?? undefined;
  }
  async function match(user: string, itemId: string, other: string, targetId: string) {
    await like(user, itemId, targetId);
    return like(other, targetId, itemId);
  }
  async function register(
    user: string,
    input: {
      title?: string;
      description: string;
      tags: Array<string>;
      searchable?: boolean;
    },
  ) {
    const { description, title = description, tags, searchable = false } = input;
    return parse(
      object({ id: string() }),
      await publish(user, { title, description, tags }, { searchable }),
    ).id;
  }
  function vote(user: string, proposalId: string | undefined, decision = "approve") {
    return call(user, "respond_to_proposal", { proposalId, decision });
  }

  return { d1, rpc, call, page, publish, list, register, like, match, vote };
}

export const rejected = (reason: string): { rejected: unknown } => ({
  rejected: expect.stringContaining(reason),
});
export const book = { title: "本", description: "文庫本", tags: ["本"] };
