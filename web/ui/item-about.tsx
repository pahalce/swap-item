import type { Item } from "../contract.ts";
import { detailsOf } from "./item.ts";
import { SheetDescription } from "./sheet.tsx";
import { Tags } from "./tags.tsx";

export function ItemAbout({ item }: { item: Item & { tags: ReadonlyArray<string> } }) {
  return (
    <>
      <SheetDescription className="whitespace-pre-line text-sub">
        {detailsOf(item) ?? "説明はまだありません。"}
      </SheetDescription>
      <Tags tags={item.tags} className="mt-16" />
    </>
  );
}
