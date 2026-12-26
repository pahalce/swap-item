import { object, parse, string } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import { storeItem } from "../tests/stored-item.ts";
import { api, postVideo, videoBytes } from "../tests/video.ts";
import app from "../tests/app.ts";

const d1 = setupTestD1();
const { env, member } = setupMembers(d1);
const minutes = 60_000;

async function prepare(token: string) {
  const answer = await api(env(), token, "prepare_item", {});
  return parse(object({ captureId: string(), captureUrl: string() }), await answer.json());
}
async function newCaptureUrl() {
  return (await prepare((await member()).token)).captureUrl;
}
async function videoUrlOf(token: string, captureId: string) {
  const answer = await api(env(), token, "get_capture_video", { captureId });
  return parse(object({ videoUrl: string() }), await answer.json()).videoUrl;
}
function passTime(ms: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
}
const bytes = (text: string) => new TextEncoder().encode(text);
const storedVideos = async () => (await d1.photos.list({ prefix: "videos/" })).objects;

afterEach(async () => {
  vi.useRealTimers();
  await d1.photos.delete((await storedVideos()).map(({ key }) => key));
});

describe("撮影の期限", () => {
  it.each([
    { elapsed: 29, status: 201 },
    { elapsed: 31, status: 410 },
  ])(
    "撮影リンクの発行から $elapsed 分後に動画を送った時、$status を返すこと",
    async ({ elapsed, status }) => {
      const url = await newCaptureUrl();
      passTime(elapsed * minutes);

      const response = await postVideo(env(), url);

      expect(response.status).toBe(status);
    },
  );

  it.each([
    { elapsed: 9, status: 200 },
    { elapsed: 11, status: 404 },
  ])(
    "AI用の動画URLの発行から $elapsed 分後に開いた時、$status を返すこと",
    async ({ elapsed, status }) => {
      const { token } = await member();
      const { captureId, captureUrl } = await prepare(token);
      await postVideo(env(), captureUrl);
      const url = await videoUrlOf(token, captureId);
      passTime(elapsed * minutes);

      const response = await app.request(url, {}, env());

      expect(response.status).toBe(status);
    },
  );
});

describe("受け付ける動画", () => {
  const paddingLargerThanInspectedWindow = "\0".repeat(600 * 1024);

  it.each([
    {
      name: "映像の情報が末尾にあるMOV",
      mime: "video/quicktime",
      body: bytes(`\0\0\0\u0014ftypqt  ${paddingLargerThanInspectedWindow}hdlr00000000vide`),
    },
    {
      name: "WebM",
      mime: "video/webm",
      body: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...bytes("webm V_VP9")]),
    },
  ])("$name を送った時、保存すること", async ({ mime, body }) => {
    const url = await newCaptureUrl();

    const response = await postVideo(env(), url, body, mime);

    expect(response.status).toBe(201);
    expect(await storedVideos()).toHaveLength(1);
  });

  it.each([
    { name: "80 MBを超える", length: "80000001", status: 413 },
    { name: "大きさが分からない", length: null, status: 411 },
    { name: "申告と実際の大きさが違う", length: "999", status: 400 },
  ])("$name 動画を送った時、$status を返し保存しないこと", async ({ length, status }) => {
    const url = await newCaptureUrl();

    const response = await postVideo(env(), url, videoBytes, "video/mp4", length);

    expect(response.status).toBe(status);
    expect(await storedVideos()).toEqual([]);
  });

  it("別のサイトから動画が送られた時、403を返し保存しないこと", async () => {
    const url = await newCaptureUrl();

    const response = await app.request(
      url,
      {
        method: "POST",
        headers: { Origin: "https://evil.example", "Content-Type": "video/mp4" },
        body: videoBytes,
      },
      env(),
    );

    expect(response.status).toBe(403);
    expect(await storedVideos()).toEqual([]);
  });
});

async function play(range: string) {
  const { owner, cookie } = await member();
  const id = crypto.randomUUID();
  const path = "/items/videos/" + id;
  await storeItem(d1.db, { id, owner, tags: ["本"], video: path });
  await d1.photos.put("videos/" + id, "0123456789");
  return app.request(origin + path, { headers: { cookie, Range: range } }, env());
}

describe("動画の部分再生", () => {
  it.each([
    { range: "bytes=-3", body: "789", contentRange: "bytes 7-9/10" },
    { range: "bytes=8-", body: "89", contentRange: "bytes 8-9/10" },
    { range: "bytes=8-99", body: "89", contentRange: "bytes 8-9/10" },
  ])("$range を求めた時、$contentRange を返すこと", async ({ range, body, contentRange }) => {
    const response = await play(range);

    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe(contentRange);
    expect(await response.text()).toBe(body);
  });

  it("動画の長さを超える位置を求めた時、416と全体の長さを返すこと", async () => {
    const response = await play("bytes=10-");

    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */10");
  });
});
