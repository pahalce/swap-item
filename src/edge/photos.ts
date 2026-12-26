import { photoKey, photoPath, videoKey, videoPath } from "./media-keys.ts";

export async function discardUploadedMedia(bucket: Pick<R2Bucket, "delete">, media: string) {
  const key = media.startsWith(videoPath(""))
    ? videoKey(media.slice(videoPath("").length))
    : media.startsWith(photoPath(""))
      ? photoKey(media.slice(photoPath("").length))
      : null;
  if (!key) {
    return;
  }
  try {
    await bucket.delete(key);
  } catch (error) {
    console.error("Media removal failed", error);
  }
}
