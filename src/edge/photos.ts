import type { InferOutput } from "valibot";
import type { registerItem } from "../modules/item/domain.ts";

type Registration = InferOutput<typeof registerItem>;
type Upload = Omit<Registration, "photo"> & {
  photo: { mime: string; bytes: Uint8Array<ArrayBuffer> };
};

export const photoPath = (id: string) => "/items/photos/" + id;

export function photoStore(bucket: R2Bucket) {
  return {
    async register(
      input: Upload,
      save: (id: string, item: Registration) => Promise<{ id: string } | { error: string }>,
    ) {
      const key = crypto.randomUUID();
      await bucket.put(key, input.photo.bytes, { httpMetadata: { contentType: input.photo.mime } });
      let registered = false;
      try {
        const result = await save(key, { ...input, photo: photoPath(key) });
        registered = "id" in result;
        return result;
      } finally {
        if (!registered) {
          await bucket.delete(key);
        }
      }
    },
    get: (key: string) => bucket.get(key),
    // Delete an uploaded photo once its item is gone. External HTTPS URLs are not ours.
    async discard(photo: string) {
      const key = photo.startsWith(photoPath("")) ? photo.slice(photoPath("").length) : null;
      if (!key) {
        return;
      }
      try {
        await bucket.delete(key);
      } catch (error) {
        // The item row is already gone, so the orphaned object can no longer be served.
        console.error("Photo removal failed", error);
      }
    },
  };
}
