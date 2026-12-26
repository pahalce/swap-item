import { createToaster, Toast, ToastAction, ToastRegion, ToastTitle } from "@ui-sdk/react/toast";

export const toaster = createToaster();

export function Toasts() {
  return (
    <ToastRegion
      toaster={toaster}
      side="top"
      align="center"
      className="fixed inset-x-0 top-0 mx-auto translate-none! mt-[calc(60px+env(safe-area-inset-top,0px))] w-[min(100%-32px,380px)]"
    >
      {() => (
        <Toast className="absolute inset-x-0 top-0 z-[calc(100-var(--toast-index))] flex translate-x-(--toast-swipe-x,0px) translate-y-[calc(var(--toast-index)*10px+var(--toast-swipe-y,0px))] scale-[calc(1-var(--toast-index)*0.05)] items-center justify-between gap-12 rounded-tile bg-ink px-16 py-12 font-display text-body font-bold text-card transition-[translate,scale,opacity] duration-400 select-none data-ending-style:opacity-0 data-starting-style:opacity-0 motion-safe:data-starting-style:-translate-y-full data-swiping:transition-none motion-reduce:transition-opacity motion-reduce:duration-160">
          <ToastTitle className="text-pretty [word-break:auto-phrase] [line-break:strict]" />
          <ToastAction className="min-h-44 flex-none px-4 underline underline-offset-4 focus-visible:outline-card" />
        </Toast>
      )}
    </ToastRegion>
  );
}
