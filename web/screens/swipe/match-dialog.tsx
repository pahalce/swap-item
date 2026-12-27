import type { Item } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { CelebrationDialog, DialogDescription, DialogTitle } from "../../ui/dialog.tsx";
import { SwapIcon } from "../../ui/icons.tsx";
import { nameOf } from "../../ui/item.ts";
import { Link } from "../../ui/navigation.tsx";
import { Thumbnail } from "../../ui/picture.tsx";
import { travels } from "../../ui/travels.ts";
import { useLastWhileClosing } from "./last-while-closing.ts";
import type { Match } from "./session.ts";

const tile =
  "block aspect-4/5 w-full overflow-hidden rounded-card border-5 border-card bg-well text-[min(3rem,64px)] transition-transform duration-700 ease-spring in-data-ending-style:transition-none motion-reduce:transition-none";
const caption =
  "name-lines-3 -mx-6 mt-16 font-display text-body leading-normal font-bold text-balance short:mt-8";

export function MatchDialog({
  match,
  offers,
  onClose,
}: {
  match: Match | null;
  offers: ReadonlyArray<Item>;
  onClose: () => void;
}) {
  const shown = useLastWhileClosing(match);
  const offer = offers.find(({ id }) => id === shown?.offerId);
  if (!shown || !offer) {
    return null;
  }
  return (
    <CelebrationDialog
      subject={shown.proposalId}
      open={match !== null}
      onClose={onClose}
      later="あとで決める"
    >
      <div className="relative grid max-w-full grid-cols-[repeat(2,minmax(0,150px))] gap-20 short:grid-cols-[repeat(2,minmax(0,max(96px,4rem)))] flat:row-span-4 flat:self-center">
        <figure className="z-1 min-w-0">
          <span
            className={`${tile} [transform:rotate(-4deg)] motion-safe:in-data-starting-style:[transform:translateX(190%)_rotate(16deg)]`}
            style={travels("receive", shown.proposalId)}
          >
            <Thumbnail item={shown.card} />
          </span>
          <figcaption className={caption}>
            <small className="block text-label">受け取る</small>
            {nameOf(shown.card)}
          </figcaption>
        </figure>
        <span
          aria-hidden="true"
          className="absolute top-[min(94px,26vw)] left-1/2 z-2 -m-28 grid size-56 place-items-center rounded-full bg-card text-[min(1.875rem,36px)] text-trade [transition:transform_420ms_var(--ease-spring)_260ms,opacity_120ms_ease_260ms] in-data-ending-style:transition-none in-data-starting-style:opacity-0 motion-safe:in-data-starting-style:[transform:scale(0.8)_rotate(-120deg)] motion-reduce:transition-none short:top-[calc(max(96px,4rem)*0.625)] short:-m-20 short:size-40 short:text-[min(1.375rem,26px)]"
        >
          <SwapIcon />
        </span>
        <figure className="min-w-0">
          <span
            className={`${tile} [transform:rotate(4deg)] motion-safe:in-data-starting-style:[transform:translateX(-190%)_rotate(-16deg)]`}
            style={travels("give", shown.proposalId)}
          >
            <Thumbnail item={offer} />
          </span>
          <figcaption className={caption}>
            <small className="block text-label">渡す</small>
            {nameOf(offer)}
          </figcaption>
        </figure>
      </div>
      <div className="min-h-0 max-w-full overflow-y-auto flat:col-start-2">
        <DialogTitle className="text-[min(1.875rem,8.4vw)] leading-[1.3] tracking-[-0.02em] text-balance short:text-[min(1.5rem,8.4vw)]">
          マッチしました
        </DialogTitle>
        <DialogDescription className="mt-10 text-body text-balance">
          お互いに「ほしい」品です。
          <br />
          じっくり見て、交換するか決めましょう。
        </DialogDescription>
      </div>
      <Link
        href={`/items/proposals/${shown.proposalId}`}
        ready
        className={`w-full flat:col-start-2 ${buttonStyle("paper", "tight")}`}
      >
        交換するか決める
      </Link>
    </CelebrationDialog>
  );
}
