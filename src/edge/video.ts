import { photoKey, videoKey } from "./media-keys.ts";
import { isJpeg, stillLength, stillType, takeLeadingBytes } from "./still.ts";

export const videoLimit = 80_000_000;

const formats = new Set(["video/mp4", "video/quicktime", "video/webm"]);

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
  const metadataAfterMedia = async () =>
    size > windowSize && track.test(decoder.decode(await read(size - windowSize)));
  return track.test(prefix) || (await metadataAfterMedia());
}

const unreadableStill = () =>
  Response.json({ error: "動画の静止画を読み取れませんでした。" }, { status: 400 });

export async function uploadVideo(
  bucket: R2Bucket,
  req: Request,
  attach: (video: { id: string; still: boolean }) => Promise<boolean>,
) {
  const length = req.headers.get("content-length");
  const stillSize = stillLength(req.headers);
  const size = Number(length) - (stillSize ?? 0);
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
  if (!Number.isSafeInteger(size) || size < 1 || size > videoLimit) {
    return Response.json({ error: "80 MB以下の動画を選んでください。" }, { status: 413 });
  }
  if (stillSize === null) {
    return unreadableStill();
  }
  const still = stillSize ? await takeLeadingBytes(req.body, stillSize) : null;
  if (still && !isJpeg(still)) {
    return unreadableStill();
  }
  const id = crypto.randomUUID();
  const key = videoKey(id);
  const video = still ? req.body.pipeThrough(new FixedLengthStream(size)) : req.body;
  const stored = await bucket.put(key, video, { httpMetadata: { contentType: mime } });
  let saved = false;
  try {
    if (stored.size !== size || !(await isVideo(bucket, key, size, mime))) {
      return Response.json(
        { error: "動画の映像トラックを確認できませんでした。" },
        { status: 400 },
      );
    }
    if (still) {
      await bucket.put(photoKey(id), still, { httpMetadata: { contentType: stillType } });
    }
    if (!(await attach({ id, still: still !== null }))) {
      return Response.json({ error: "撮影済みか期限切れです。" }, { status: 409 });
    }
    saved = true;
    return Response.json({ status: "awaiting_analysis" }, { status: 201 });
  } finally {
    if (!saved) {
      await discardVideos(bucket, [id]);
    }
  }
}

export async function discardVideos(bucket: Pick<R2Bucket, "delete">, ids: Array<string>) {
  await bucket.delete(ids.flatMap((id) => [videoKey(id), photoKey(id)]));
}

type ByteRange = { offset: number; length?: number } | { suffix: number };

const exactInteger = (value: number) => Math.min(value, Number.MAX_SAFE_INTEGER);

function requestedRange(header: string | undefined): ByteRange | "reversed" | undefined {
  const [, first, last] = (header ? /^bytes=(\d*)-(\d*)$/u.exec(header) : null) ?? [];
  if (!first) {
    return last ? { suffix: exactInteger(Number(last)) } : undefined;
  }
  const offset = exactInteger(Number(first));
  if (!last) {
    return { offset };
  }
  if (Number(last) < Number(first)) {
    return "reversed";
  }
  return { offset, length: exactInteger(exactInteger(Number(last)) - offset + 1) };
}

function servedBytes(range: ByteRange | undefined, size: number) {
  if (!range) {
    return { start: 0, length: size };
  }
  if ("suffix" in range) {
    const start = Math.max(0, size - range.suffix);
    return { start, length: size - start };
  }
  const { offset, length = size } = range;
  return { start: offset, length: Math.min(length, size - offset) };
}

const rangeNotSatisfiable = (size: number) =>
  new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });

export async function streamVideo(bucket: R2Bucket, id: string, header: string | undefined) {
  const key = videoKey(id);
  const range = requestedRange(header);
  if (range === "reversed") {
    const info = await bucket.head(key);
    return info ? rangeNotSatisfiable(info.size) : new Response(null, { status: 404 });
  }
  let object;
  try {
    object = await bucket.get(key, range ? { range } : {});
  } catch (error) {
    const info = range && (await bucket.head(key));
    if (!info || servedBytes(range, info.size).length > 0) {
      throw error;
    }
    return rangeNotSatisfiable(info.size);
  }
  if (!object) {
    return new Response(null, { status: 404 });
  }
  const { start, length } = servedBytes(range, object.size);
  if (range && length <= 0) {
    await object.body.cancel();
    return rangeNotSatisfiable(object.size);
  }
  const headers = new Headers({
    "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
    "Content-Length": String(length),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "private, no-store",
  });
  if (range) {
    headers.set("Content-Range", "bytes " + start + "-" + (start + length - 1) + "/" + object.size);
  }
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
