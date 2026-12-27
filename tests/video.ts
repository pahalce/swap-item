import "./fixed-length-stream.ts";
import type { setupTestD1 } from "./d1.ts";
import { object, parse, string } from "valibot";
import app from "./app.ts";
import { origin } from "./google.ts";
import { videoBytes } from "./video-bytes.ts";

export { videoBytes };

export const stillBytes = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02);

export function postVideo(
  env: TestEnv,
  url: string,
  bytes = videoBytes,
  mime = "video/mp4",
  declaredLength?: string | null,
  still: Uint8Array | null = null,
) {
  const body = new Uint8Array([...(still ?? []), ...bytes]);
  const contentLength = declaredLength === undefined ? String(body.length) : declaredLength;
  return app.request(
    url,
    {
      method: "POST",
      headers: {
        "content-type": mime,
        ...(contentLength !== null && { "content-length": contentLength }),
        ...(still && { "x-still-length": String(still.length) }),
      },
      body,
    },
    { DB: env.DB, PHOTOS: testBucket(env.PHOTOS) },
    { waitUntil: () => {}, passThroughOnException: () => {}, props: {} },
  );
}

type TestEnv = {
  DB: D1Database;
  PHOTOS: ReturnType<typeof setupTestD1>["photos"];
};
function testBucket(bucket: TestEnv["PHOTOS"]) {
  return {
    get: bucket.get.bind(bucket),
    delete: bucket.delete.bind(bucket),
    put: async (
      key: string,
      value: ReadableStream | Uint8Array,
      options: { httpMetadata: { contentType: string } },
    ) => bucket.put(key, await new Response(value).arrayBuffer(), options),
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
export async function prepareItem(env: TestEnv, token: string) {
  const answer = await api(env, token, "prepare_item", {});
  return parse(object({ captureId: string(), captureUrl: string() }), await answer.json());
}
export async function videoUrlOf(env: TestEnv, token: string, captureId: string) {
  const answer = await api(env, token, "get_capture_video", { captureId });
  return parse(object({ videoUrl: string() }), await answer.json()).videoUrl;
}
export async function finishVideo(
  env: TestEnv,
  token: string,
  input: object,
  still: Uint8Array | null = null,
) {
  const { captureId, captureUrl } = await prepareItem(env, token);
  await postVideo(env, captureUrl, videoBytes, "video/mp4", undefined, still);
  const videoUrl = await videoUrlOf(env, token, captureId);
  await (await app.request(videoUrl, {}, env)).arrayBuffer();
  const { confirmationId } = parse(
    object({ confirmationId: string() }),
    await (await api(env, token, "review_item", { captureId, ...input })).json(),
  );
  return api(env, token, "register_item", { captureId, confirmationId, confirmed: true });
}
