import type { ReactNode } from "react";
import { Header, Shortcuts } from "./header.tsx";

export function Page({
  section,
  unanswered,
  children,
}: {
  section: "swipe" | "matches";
  unanswered: number;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pl-[env(safe-area-inset-left,0px)]">
      <Header section={section} unanswered={unanswered}>
        <Shortcuts />
      </Header>
      <main className="mx-auto max-w-1200 px-18 pb-64 tablet:px-30">{children}</main>
    </div>
  );
}
