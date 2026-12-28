import { buttonStyle } from "./button.ts";
import { Page } from "./frame.tsx";
import { unansweredSoFar } from "./header.tsx";
import type { Section } from "./header.tsx";
import { useNavigation } from "./navigation.tsx";

export function CannotLoad({ section }: { section: Section }) {
  const { reload } = useNavigation();
  return (
    <Page section={section} unanswered={unansweredSoFar()}>
      <section className="grid justify-items-center gap-6 px-12 pt-[18vh] text-center">
        <h1 className="text-page">読み込めませんでした</h1>
        <p className="text-body text-balance text-sub">通信を確かめて、もう一度お試しください。</p>
        <button type="button" onClick={reload} className={`mt-16 ${buttonStyle("ink")}`}>
          もう一度読み込む
        </button>
      </section>
    </Page>
  );
}
