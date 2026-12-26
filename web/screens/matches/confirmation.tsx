import type { KeyboardEvent } from "react";
import { buttonStyle } from "../../ui/button.ts";
import { Clauses } from "../../ui/clauses.tsx";
import { Problem } from "../../ui/problem.tsx";
import type { Decision } from "./model.ts";
import { final } from "./words.ts";

type Question = {
  title: string;
  notes: ReadonlyArray<string | ReadonlyArray<string>>;
  button: string;
};

function keepFocusInside(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab") {
    return;
  }
  event.preventDefault();
  const buttons = event.currentTarget.querySelectorAll("button");
  const at = Array.from<Element | null>(buttons).indexOf(document.activeElement);
  const next = event.shiftKey ? Math.max(at, 0) - 1 : at + 1;
  buttons[(next + buttons.length) % buttons.length]?.focus();
}

export function Confirmation({
  id,
  decision,
  question: { title, notes, button },
  sending,
  problem,
  onToggle,
  onSubmit,
}: {
  id: string;
  decision: Decision;
  question: Question;
  sending: boolean;
  problem: string;
  onToggle: (opened: number | null) => void;
  onSubmit: () => void;
}) {
  return (
    <div
      id={decision}
      popover="auto"
      tabIndex={-1}
      autoFocus
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${decision}-title`}
      data-surface
      onBeforeToggle={(event) => onToggle(event.newState === "open" ? event.timeStamp : null)}
      onToggle={(event) => event.newState === "open" && event.currentTarget.focus()}
      onKeyDown={keepFocusInside}
      className="inset-x-0 top-auto bottom-[calc(10px+env(safe-area-inset-bottom,0px))] mx-auto max-h-[calc(100dvh-20px-env(safe-area-inset-bottom,0px))] w-[min(420px,calc(100vw-20px))] overflow-y-auto overscroll-contain rounded-card bg-card px-24 pt-26 pb-20 text-ink wrap-anywhere opacity-0 transition-[translate,scale,opacity,overlay,display] transition-discrete duration-260 ease-drawer outline-none backdrop:bg-shade backdrop:opacity-0 backdrop:transition-[opacity,overlay,display] backdrop:transition-discrete backdrop:duration-200 open:opacity-100 open:backdrop:opacity-100 motion-safe:[translate:0_60px] motion-safe:open:[translate:0_0] starting:open:opacity-0 starting:open:backdrop:opacity-0 motion-safe:starting:open:[translate:0_60px] tablet:inset-0 tablet:m-auto tablet:h-fit motion-safe:tablet:[translate:0_0] motion-safe:tablet:[scale:0.96] motion-safe:tablet:open:[scale:1] motion-safe:tablet:starting:open:[translate:0_0] motion-safe:tablet:starting:open:[scale:0.96]"
    >
      <h2 id={`${decision}-title`} className="mb-6 text-title">
        {title}
      </h2>
      {notes.map((note) => (
        <p key={String(note)} className="my-4 text-body text-sub">
          <Clauses of={note} />
        </p>
      ))}
      <p className="mt-10 text-body font-bold text-ink">{final}</p>
      <Problem text={problem} className="mt-10" />
      <form
        method="post"
        action={`/items/proposals/${id}/answer`}
        className="mt-20 grid gap-8 flat:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <button
          type="submit"
          name="decision"
          value={decision}
          aria-disabled={sending}
          className={buttonStyle(decision === "approve" ? "trade" : "ink")}
        >
          {sending ? "送っています" : button}
        </button>
        <button
          type="button"
          popoverTarget={decision}
          popoverTargetAction="hide"
          aria-disabled={sending}
          className={`${buttonStyle("quiet")} flat:-order-1`}
        >
          まだ考える
        </button>
      </form>
    </div>
  );
}
