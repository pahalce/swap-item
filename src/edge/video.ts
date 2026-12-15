import { videoLimitBytes } from "../adapters/inbound/web.ts";
export const videoPath = (id: string) => "/items/videos/" + id;
const videoKey = (id: string) => "videos/" + id;

const formats = new Set(["video/mp4", "video/quicktime", "video/webm"]);

// Check for a video track as well as a container header. MP4/MOV metadata
// can follow the media data, so inspect the tail without buffering the file.
async function isVideo(bucket: R2Bucket, key: string, size: number, mime: string) {
  const windowSize = 512 * 1024;
  async function read(offset: number) {
    const part = await bucket.get(key, { range: { offset, length: Math.min(size, windowSize) } });
    if (!part) {
      throw new Error("Missing uploaded video");
    }
    return new Uint8Array(await part.arrayBuffer());
  }
  const head = await read(0);
  const decoder = new TextDecoder("latin1");
  const prefix = decoder.decode(head);
  if (mime === "video/webm") {
    return (
      head.slice(0, 4).toHex() === "1a45dfa3" &&
      prefix.includes("webm") &&
      /V_(VP8|VP9|AV1)/u.test(prefix)
    );
  }
  if (prefix.slice(4, 8) !== "ftyp") {
    return false;
  }
  const track = /hdlr.{8}vide/su;
  return (
    track.test(prefix) ||
    (size > windowSize && track.test(decoder.decode(await read(size - windowSize))))
  );
}

export async function uploadVideo(
  bucket: R2Bucket,
  req: Request,
  attach: (id: string) => Promise<boolean>,
) {
  const length = req.headers.get("content-length");
  const size = Number(length);
  const mime = req.headers.get("content-type")?.split(";")[0]?.toLowerCase();
  if (!mime || !formats.has(mime) || !req.body) {
    return Response.json({ error: "MP4・MOV・WebMの動画を選んでください。" }, { status: 415 });
  }
  if (!length) {
    return Response.json(
      { error: "動画の大きさを確認できませんでした。もう一度お試しください。" },
      { status: 411 },
    );
  }
  if (!Number.isSafeInteger(size) || size < 1 || size > videoLimitBytes) {
    return Response.json({ error: "80 MB以下の動画を選んでください。" }, { status: 413 });
  }
  const id = crypto.randomUUID();
  const key = videoKey(id);
  const stored = await bucket.put(key, req.body, { httpMetadata: { contentType: mime } });
  let saved = false;
  try {
    if (stored.size !== size || !(await isVideo(bucket, key, size, mime))) {
      return Response.json(
        { error: "動画の映像トラックを確認できませんでした。" },
        { status: 400 },
      );
    }
    if (!(await attach(id))) {
      return Response.json({ error: "撮影済みか期限切れです。" }, { status: 409 });
    }
    saved = true;
    return Response.json({ status: "awaiting_analysis" }, { status: 201 });
  } finally {
    if (!saved) {
      await bucket.delete(key);
    }
  }
}

export async function discardVideos(bucket: Pick<R2Bucket, "delete">, ids: Array<string>) {
  await bucket.delete(ids.map(videoKey));
}

export async function streamVideo(bucket: R2Bucket, id: string, range: string | undefined) {
  const key = videoKey(id);
  const info = await bucket.head(key);
  if (!info) {
    return new Response(null, { status: 404 });
  }
  const { size } = info;
  let start = 0,
    end = size - 1;
  // A Range this handler cannot parse (e.g. multiple ranges) is ignored per RFC 9110.
  const match = range ? /^bytes=(\d*)-(\d*)$/u.exec(range) : null;
  const partial = Boolean(match && (match[1] || match[2]));
  if (match && partial) {
    const invalid = () =>
      new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
    start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    if (match[1] && match[2]) {
      end = Math.min(end, Number(match[2]));
    }
    if (start > end) {
      return invalid();
    }
  }
  const length = end - start + 1;
  const object = await bucket.get(key, { range: { offset: start, length } });
  if (!object) {
    return new Response(null, { status: 404 });
  }
  const headers = new Headers({
    "Content-Type": info.httpMetadata?.contentType ?? "application/octet-stream",
    "Content-Length": String(length),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "private, no-store",
  });
  if (partial) {
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  return new Response(object.body, { status: partial ? 206 : 200, headers });
}
