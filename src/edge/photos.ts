export const photoPath = (id: string) => "/items/photos/" + id;

export function photoStore(bucket: R2Bucket) {
  return {
    get: (key: string) => bucket.get(key),
    // Delete an uploaded photo once its item is gone. External HTTPS URLs are not ours.
    async discard(photo: string) {
      const key = photo.startsWith("/items/videos/")
        ? "videos/" + photo.slice("/items/videos/".length)
        : photo.startsWith(photoPath(""))
          ? photo.slice(photoPath("").length)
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
    },
  };
}
