import { safeParse, pick } from "valibot";
import { registerItem } from "../../modules/item/domain.ts";

const fields = pick(registerItem, ["tags", "description", "preference", "alternatives"]);
export const maxPhotoBytes = 1_000_000;

export async function parseUpload(form: FormData) {
  const photo = await parsePhoto(form.get("photo"));
  if (!photo.value) {
    return photo;
  }
  const tags = form.get("tags");
  const description = form.get("description");
  const preference = form.get("preference");
  const wanted = form.get("wanted");
  const parsed = safeParse(fields, {
    preference:
      typeof preference === "string" ? preference.trim() || undefined : (preference ?? undefined),
    alternatives:
      typeof wanted === "string" && wanted.trim()
        ? wanted
            .trim()
            .split(/\s+/u)
            .map((tag) => [tag])
        : undefined,
    tags: typeof tags === "string" ? tags.trim().split(/\s+/u) : [],
    description:
      typeof description === "string"
        ? description.trim() || undefined
        : (description ?? undefined),
  });
  if (!parsed.success) {
    return {
      error:
        "タグは各64文字以内で1〜20個、説明は1000文字、希望メモは500文字以内、希望タグは各64文字以内で10個までです。",
    };
  }
  return {
    value: {
      ...parsed.output,
      searchable: parsed.output.alternatives ? form.get("publish") === "yes" : undefined,
      photo: photo.value,
    },
  };
}

export async function parsePhoto(file: ReturnType<FormData["get"]>) {
  if (!file || typeof file === "string" || file.size > maxPhotoBytes) {
    return { error: "1 MB以下の写真を選択してください。" };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = bytes.slice(0, 16).toHex();
  const mime =
    header.startsWith("ffd8ff") && bytes.slice(-2).toHex() === "ffd9"
      ? "image/jpeg"
      : header === "89504e470d0a1a0a0000000d49484452" &&
          bytes.slice(-8).toHex() === "49454e44ae426082"
        ? "image/png"
        : /^52494646.{8}57454250565038(20|4c|58)$/u.test(header) &&
            new DataView(bytes.buffer).getUint32(4, true) === bytes.length - 8
          ? "image/webp"
          : null;
  if (!mime || mime !== file.type) {
    return { error: "JPEG・PNG・WebPの写真を選択してください。" };
  }
  return { value: { mime, bytes } };
}
