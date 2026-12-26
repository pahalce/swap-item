import { useState } from "react";
import type { Offer } from "../../contract.ts";
import { useNoDoubleTap } from "../../ui/double-tap.ts";
import { useHydrated } from "../../ui/hydrated.ts";
import { NextIcon } from "../../ui/icons.tsx";
import { detailsOf, nameOf } from "../../ui/item.ts";
import { Showcase } from "../../ui/picture.tsx";
import { Sheet, SheetDescription } from "../../ui/sheet.tsx";
import { Tags } from "../../ui/tags.tsx";

export function WholeItemButton({
  item,
  onOpenChange,
}: {
  item: Offer["receive"];
  onOpenChange?: (open: boolean) => void;
}) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const change = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  const meantForThisScreen = useNoDoubleTap();
  const wholeCardOpens = item.video ? "" : "after:absolute after:inset-0 mouse:after:hidden";
  return (
    <>
      <button
        type="button"
        disabled={!hydrated}
        aria-label={`${nameOf(item)}をくわしく見る`}
        onClick={(event) => meantForThisScreen(event.timeStamp) && change(true)}
        className={`-my-14 -mr-8 inline-flex min-h-44 items-center gap-2 px-8 font-display text-label font-bold text-sub hover:text-ink disabled:opacity-60 unscripted:hidden ${wholeCardOpens}`}
      >
        くわしく
        <NextIcon />
      </button>
      <Sheet title={nameOf(item)} open={open} onClose={() => change(false)}>
        <Showcase
          item={item}
          fit="contain"
          className="mb-18 max-h-[62dvh] w-full rounded-photo bg-well"
        />
        <SheetDescription className="whitespace-pre-line text-sub">
          {detailsOf(item) ?? "説明はまだありません。"}
        </SheetDescription>
        <Tags tags={item.tags} className="mt-16" />
      </Sheet>
    </>
  );
}
