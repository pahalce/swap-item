import type { ReactNode } from "react";
import { mainStyle, safeArea } from "./frame-style.ts";
import { Header, Shortcuts } from "./header.tsx";
import type { Section } from "./header.tsx";

export function Page({
  section,
  unanswered,
  children,
}: {
  section: Section;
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
