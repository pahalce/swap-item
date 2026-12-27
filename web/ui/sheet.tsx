import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
import { useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useNoDoubleTap } from "./double-tap.ts";
import { PassIcon } from "./icons.tsx";

export { DrawerDescription as SheetDescription } from "@ui-sdk/react/drawer";

const wide = "(min-width: 60rem)";
function useSheetSide() {
  const isWide = useSyncExternalStore(
    (changed) => {
      const query = matchMedia(wide);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(wide).matches,
    () => false,
  );
  return isWide ? "right" : "bottom";
}

function Footer({ children }: { children: ReactNode }) {
  const meantForThisSheet = useNoDoubleTap();
  return (
    <div
      className="flex-none"
      onClickCapture={(event) => {
        if (!meantForThisSheet(event.timeStamp)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {children}
    </div>
  );
}

export function Sheet({
  title,
  trigger,
  open,
  onClose,
  footer,
  children,
}: {
  title: string | null;
  trigger?: { label: string; className: string; children: ReactNode };
  open?: boolean;
  onClose?: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const side = useSheetSide();
  const [openedByTrigger, setOpenedByTrigger] = useState(false);
  const shown = open ?? openedByTrigger;
  const meantForThisSheet = useNoDoubleTap(shown);
  return (
    <Drawer
      side={side}
      open={shown}
      onOpenChange={(next, details) => {
        if (!next && details.reason === "outside-press" && !meantForThisSheet(performance.now())) {
          details.cancel();
          return;
        }
        setOpenedByTrigger(next);
        if (!next) {
          onClose?.();
        }
      }}
    >
      {trigger ? (
        <DrawerTrigger aria-label={trigger.label} className={trigger.className}>
          {trigger.children}
        </DrawerTrigger>
      ) : null}
      <DrawerBackdrop className="before:fixed before:inset-0 before:bg-shade data-closed:size-0! data-closed:duration-200!" />
      <DrawerContent
        initialFocus="content"
        data-surface
        className="group/sheet mx-auto flex max-h-[min(90dvh,800px)] w-[min(100%,480px)] flex-col rounded-t-card bg-card px-20 pb-[calc(16px+env(safe-area-inset-bottom,0px))] outline-none data-closed:duration-200! after:absolute after:inset-x-0 after:top-full after:h-[50vh] after:bg-inherit data-[side=right]:my-12 data-[side=right]:mr-12 data-[side=right]:ml-auto data-[side=right]:h-[calc(100dvh-24px)] data-[side=right]:max-h-none data-[side=right]:w-440 data-[side=right]:rounded-card data-[side=right]:after:hidden"
      >
        <div className="relative flex min-h-68 flex-none items-center pt-20 pb-10">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-8 mx-auto h-5 w-36 rounded-full bg-ink/18 group-data-[side=right]/sheet:hidden"
          />
          {title === null ? null : (
            <DrawerTitle className="max-h-[4lh] flat:max-h-[2lh] min-w-0 overflow-y-auto text-title tracking-tight wrap-anywhere">
              {title}
            </DrawerTitle>
          )}
          <DrawerClose
            aria-label="閉じる"
            className="-my-7 -mr-10 ml-auto grid size-44 flex-none place-items-center self-start rounded-full text-[min(1.375rem,28px)] text-sub transition-transform hover:text-ink pressed:scale-96"
          >
            <PassIcon />
          </DrawerClose>
        </div>
        <div
          data-drawer-no-drag={side === "right" ? "" : undefined}
          className="-mx-20 min-h-0 flex-1 overflow-y-auto overscroll-contain px-20 pt-2 pb-16 wrap-anywhere"
        >
          {children}
        </div>
        {footer ? <Footer>{footer}</Footer> : null}
      </DrawerContent>
    </Drawer>
  );
}
