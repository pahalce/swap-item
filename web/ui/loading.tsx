import { Page } from "./frame.tsx";
import { unansweredSoFar } from "./header.tsx";

export function Loading({ section }: { section: "swipe" | "matches" }) {
  return (
    <Page section={section} unanswered={unansweredSoFar()}>
      <p role="status" className="pt-[30vh] text-center text-body text-sub">
        読み込んでいます
      </p>
    </Page>
  );
}
