import type { ReactNode } from "react";
import { mainStyle, safeArea } from "./frame-style.ts";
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
    <div className={`min-h-dvh ${safeArea}`}>
      <Header section={section} unanswered={unanswered}>
        <Shortcuts />
      </Header>
      <main className={mainStyle}>{children}</main>
    </div>
  );
}
