import { videoKey, videoPath } from "./video.ts";

export const photoPath = (id: string) => "/items/photos/" + id;

// Delete an uploaded photo or video once its item is gone. External HTTPS URLs are not ours.
export async function discardMedia(bucket: Pick<R2Bucket, "delete">, media: string) {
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
    // The item row is already gone, so the orphaned object can no longer be served.
    console.error("Media removal failed", error);
  }
}
