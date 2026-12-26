import type { setupTestD1 } from "./d1.ts";
import { object, parse, string } from "valibot";
import app from "../src/index.ts";
import { origin } from "./google.ts";

// Minimal container markers for the upload and byte-range tests.
export const videoBytes = new TextEncoder().encode(
  "\u0000\u0000\u0000\u0018ftypisom00000000moovtrakmdiahdlr00000000vide",
);

export function postVideo(env: TestEnv, url: string, bytes = videoBytes, mime = "video/mp4") {
  return app.request(
    url,
    {
      method: "POST",
      headers: { "content-type": mime, "content-length": String(bytes.length) },
      body: bytes,
    },
    { DB: env.DB, PHOTOS: testBucket(env.PHOTOS) },
    { waitUntil: () => {}, passThroughOnException: () => {}, props: {} },
  );
}

type TestEnv = {
  DB: D1Database;
  PHOTOS: ReturnType<typeof setupTestD1>["photos"];
};
// Node's Request streams lose their known length crossing Miniflare's RPC boundary.
function testBucket(bucket: TestEnv["PHOTOS"]) {
  return {
    get: bucket.get.bind(bucket),
    delete: bucket.delete.bind(bucket),
    put: async (
      key: string,
      stream: ReadableStream,
      options: { httpMetadata: { contentType: string } },
    ) => bucket.put(key, await new Response(stream).arrayBuffer(), options),
  };
}
export function api(env: TestEnv, token: string, method: string, input: object) {
  return app.request(
    origin + "/api/" + method,
    {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    env,
  );
}
export async function finishVideo(env: TestEnv, token: string, input: object) {
  const { captureId, captureUrl } = parse(
    object({ captureId: string(), captureUrl: string() }),
    await (await api(env, token, "prepare_item", {})).json(),
  );
  await postVideo(env, captureUrl);
  const { videoUrl } = parse(
    object({ videoUrl: string() }),
    await (await api(env, token, "get_capture_video", { captureId })).json(),
  );
  await (await app.request(videoUrl, {}, env)).arrayBuffer();
  const { confirmationId } = parse(
    object({ confirmationId: string() }),
    await (await api(env, token, "review_item", { captureId, ...input })).json(),
  );
  return api(env, token, "register_item", { captureId, confirmationId, confirmed: true });
}
