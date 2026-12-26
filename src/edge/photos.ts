import { videoKey, videoPath } from "./video.ts";

export const photoPath = (id: string) => "/items/photos/" + id;

export async function discardUploadedMedia(bucket: Pick<R2Bucket, "delete">, media: string) {
  const key = media.startsWith(videoPath(""))
    ? videoKey(media.slice(videoPath("").length))
    : media.startsWith(photoPath(""))
      ? media.slice(photoPath("").length)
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
