import { Page } from "./frame.tsx";

export function Loading({ section }: { section: "swipe" | "matches" }) {
  return (
    <Page section={section} unanswered={0}>
      <p role="status" className="pt-[30vh] text-center text-body text-sub">
        読み込んでいます
      </p>
    </Page>
  );
}
