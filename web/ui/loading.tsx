import { Page } from "./frame.tsx";
import { unansweredSoFar } from "./header.tsx";
import type { Section } from "./header.tsx";

export function Loading({ section }: { section: Section }) {
  return (
    <Page section={section} unanswered={unansweredSoFar()}>
      <p role="status" className="pt-[30vh] text-center text-body text-sub">
        読み込んでいます
      </p>
    </Page>
  );
}
