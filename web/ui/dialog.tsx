import { Dialog, DialogBackdrop, DialogClose, DialogContent } from "@ui-sdk/react/dialog";
import { useEffect, useRef } from "react";
import type { MouseEvent, ReactNode } from "react";
import { buttonStyle } from "./button.ts";
import { doubleTapMs } from "./double-tap.ts";

export { DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";

export function CelebrationDialog({
  open,
  onClose,
  later,
  children,
}: {
  open: boolean;
  onClose: () => void;
  later: string;
  children: ReactNode;
}) {
  const opened = useRef(-Infinity);
  useEffect(() => {
    if (open) {
      opened.current = performance.now();
    }
  }, [open]);
  const ignoreDoubleTap = (event: MouseEvent) => {
    if (event.timeStamp - opened.current < doubleTapMs) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  return (
    <Dialog open={open} closeOnOutsidePress={false} onOpenChange={(next) => !next && onClose()}>
      <DialogBackdrop className="bg-trade transition-opacity duration-220 data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <DialogContent
        onClickCapture={ignoreDoubleTap}
        initialFocus="content"
        className="fixed inset-0 m-auto grid h-dvh max-h-none w-[min(100%,420px)] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,auto)_max-content] content-center justify-items-center gap-36 overflow-visible px-24 pt-[calc(16px+env(safe-area-inset-top,0px))] pb-[calc(20px+env(safe-area-inset-bottom,0px))] text-center text-card transition-opacity duration-180 outline-none auto-rows-max data-ending-style:opacity-0 data-ending-style:duration-140 data-starting-style:opacity-0 short:gap-14 flat:w-[min(100%,680px)] flat:grid-cols-[auto_minmax(0,1fr)] flat:grid-rows-[auto_auto_auto] flat:gap-x-40 flat:gap-y-12 flat:overflow-y-auto"
      >
        {children}
        <DialogClose
          className={`-mt-26 w-full short:-mt-6 flat:col-start-2 flat:mt-0 ${buttonStyle("bare")}`}
        >
          {later}
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
