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
  };
}
