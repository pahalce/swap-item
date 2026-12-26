import type { DealtCard } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { Clauses } from "../../ui/clauses.tsx";
import { detailsOf, nameOf } from "../../ui/item.ts";
import type { Decision } from "../../ui/motion.ts";
import { Showcase } from "../../ui/picture.tsx";
import { Sheet, SheetDescription } from "../../ui/sheet.tsx";
import { Tags } from "../../ui/tags.tsx";
import { WantsYours } from "./deck.tsx";
import { useLastWhileClosing } from "./last-while-closing.ts";
import { outlookOf } from "./words.ts";

export function DetailSheet({
  card,
  onClose,
  onDecide,
}: {
  card: DealtCard | null;
  onClose: () => void;
  onDecide: (decision: Decision) => void;
}) {
  const shown = useLastWhileClosing(card);
  return (
    <Sheet
      title={shown && nameOf(shown)}
      open={card !== null}
      onClose={onClose}
      footer={
        <div className="grid grid-cols-[1fr_1.6fr] gap-10 pt-12">
          <button
            type="button"
            className={buttonStyle("quiet", "tight")}
            onClick={() => onDecide("pass")}
          >
            見送る
          </button>
          <button
            type="button"
            className={buttonStyle("trade", "tight")}
            onClick={() => onDecide("like")}
          >
            ほしい
          </button>
        </div>
      }
    >
      {shown ? (
        <>
          <Showcase
            key={shown.id}
            item={shown}
            fit="contain"
            className="mb-18 max-h-[46dvh] w-full rounded-photo bg-well group-data-[side=right]/sheet:max-h-[62dvh] short:max-h-[40dvh]"
          />
          <WantsYours card={shown} />
          <SheetDescription className="mt-6 whitespace-pre-line text-sub">
            {detailsOf(shown) ?? "説明はまだありません。"}
          </SheetDescription>
          <Tags tags={shown.tags} className="mt-16" />
          <p className="mt-20 border-t border-line pt-16 text-body text-sub">
            <Clauses of={outlookOf(shown)} />
          </p>
        </>
      ) : null}
    </Sheet>
  );
}
