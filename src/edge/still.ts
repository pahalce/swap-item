export const stillLimit = 1_000_000;
export const stillLengthHeader = "X-Still-Length";
export const stillType = "image/jpeg";

export function stillLength(headers: Headers) {
  const length = Number(headers.get(stillLengthHeader) ?? 0);
  return Number.isSafeInteger(length) && length >= 0 && length <= stillLimit ? length : null;
}

export async function takeLeadingBytes(body: ReadableStream, length: number) {
  const taken = new Uint8Array(length);
  const reader = body.getReader({ mode: "byob" });
  let filled = 0;
  while (filled < length) {
    const { value, done } = await reader.read(new Uint8Array(length - filled));
    if (done) {
      break;
    }
    taken.set(value, filled);
    filled += value.length;
  }
  reader.releaseLock();
  return taken;
}

export const isJpeg = (bytes: Uint8Array) => bytes.slice(0, 3).toHex() === "ffd8ff";
