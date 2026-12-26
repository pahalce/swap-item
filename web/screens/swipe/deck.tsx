import { memo } from "react";
import type { ReactNode } from "react";
import type { DealtCard } from "../../contract.ts";
import { DetailIcon, PassIcon, SwapIcon, UndoIcon } from "../../ui/icons.tsx";
import { detailsOf, nameOf } from "../../ui/item.ts";
import type { Decision } from "../../ui/motion.ts";
import { DeckParts } from "../../ui/swipe-deck.ts";
import { useHydrated } from "../../ui/hydrated.ts";
import type { Urgency } from "../../ui/picture.tsx";
import { MovingPicture } from "./media.tsx";
import { wantsYours } from "./words.ts";

function urgencyOf(cardsAhead: number): Urgency {
  if (cardsAhead <= 0) {
    return "first";
  }
  return cardsAhead === 1 ? "soon" : "later";
}

export type DeckItem = { key: string; card: DealtCard; decision: Decision | null };

const keptWhileFlying = 6;
const keptAhead = 4;

export function WantsYours({ card, className = "" }: { card: DealtCard; className?: string }) {
  return card.wantsYours ? (
    <p
      className={`flex items-center gap-6 font-display text-note leading-normal font-bold text-trade ${className}`}
    >
      <SwapIcon className="text-[1rem]" />
      {wantsYours}
    </p>
  ) : null;
}

const stamp =
  "pointer-events-none absolute top-24 rounded-small px-18 py-9 font-display text-[1.25rem] leading-[1.4] font-bold text-card opacity-0 transition-transform duration-180 will-change-[opacity]";

const CardFace = memo(function CardFace({
  item,
  playing,
  needed,
}: {
  item: DealtCard;
  playing: boolean;
  needed: Urgency;
}) {
  const about = detailsOf(item);
  return (
    <>
      <div className="absolute inset-0 flex flex-col overflow-hidden rounded-[inherit] bg-card p-8 shadow-card wide:pb-22">
        <div className="min-h-0 flex-1 overflow-hidden rounded-photo bg-well text-[min(6rem,120px)]">
          <MovingPicture item={item} playing={playing} needed={needed} />
        </div>
        <div className="flex-none px-12 pt-14 pb-12 wrap-anywhere short:px-10 short:pt-8 short:pb-6 wide:sr-only">
          <WantsYours card={item} className="mb-3" />
          <h2 className="name-lines-2 text-page tracking-tight short:text-subtitle [@media(max-height:620px)]:line-clamp-1">
            {nameOf(item)}
          </h2>
          {about ? (
            <p className="mt-4 line-clamp-2 text-body text-sub short:mt-0 short:line-clamp-1 flat:hidden">
              {about}
            </p>
          ) : null}
        </div>
      </div>
      <span
        data-veil
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] bg-paper opacity-0 will-change-[opacity]"
      />
      <span
        data-stamp="like"
        aria-hidden="true"
        className={`${stamp} left-24 origin-left bg-trade motion-safe:group-data-[armed=like]/deck:in-data-[place=top]:scale-110`}
      >
        ほしい
      </span>
      <span
        data-stamp="pass"
        aria-hidden="true"
        className={`${stamp} right-24 origin-right bg-ink motion-safe:group-data-[armed=pass]/deck:in-data-[place=top]:scale-110`}
      >
        見送る
      </span>
    </>
  );
});

const dockButton =
  "group/key pointer-events-auto grid min-w-48 justify-items-center gap-5 font-display text-[min(0.6875rem,6vw)] leading-[1rem] font-bold whitespace-nowrap disabled:opacity-40 narrow:min-w-44";
const keyFace =
  "relative grid place-items-center overflow-hidden rounded-full bg-card shadow-key transition-transform duration-160 group-active/key:group-enabled/key:scale-96";
const bigKey = `${keyFace} size-68 text-[min(1.875rem,36px)] narrow:size-60 short:size-54 short:text-[min(1.5625rem,32px)]`;
const smallKey = `${keyFace} mb-10 size-48 text-[min(1.375rem,28px)] narrow:size-44 short:mb-3`;
const fill =
  "absolute inset-0 grid place-items-center text-card opacity-0 will-change-[opacity] group-disabled/key:opacity-0!";

export function SwipeDeck({
  entries,
  index,
  onDecide,
  onUndo,
  onOpen,
  onHoldingChange,
  hint = false,
  loading,
  empty,
}: {
  entries: ReadonlyArray<DeckItem>;
  index: number;
  onDecide: (key: string, decision: Decision) => void;
  onUndo: (key: string) => void;
  onOpen: (key: string) => void;
  onHoldingChange?: (holding: boolean) => void;
  hint?: boolean;
  loading: boolean;
  empty: ReactNode;
}) {
  const hydrated = useHydrated();
  const start = Math.max(0, index - keptWhileFlying);
  return (
    <DeckParts.Root
      entries={entries}
      index={index}
      onDecide={({ key, decision }) => onDecide(key, decision)}
      onUndo={(key) => onUndo(key)}
      onOpenCard={(key) => onOpen(key)}
      onHoldingChange={onHoldingChange}
      hint={hint}
      role="group"
      inert={loading || !hydrated}
      aria-busy={loading}
      aria-label="ほしい品を選ぶカード"
      className="group/deck pointer-events-none relative z-1 col-start-1 row-start-1 grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] transition-opacity duration-200 aria-busy:opacity-50"
    >
      <div className="relative mb-42 short:mb-34 flat:mb-14">
        {index >= entries.length ? empty : null}
        {entries.slice(start, index + keptAhead).map(({ key, card }, offset) => (
          <DeckParts.Card
            key={key}
            value={key}
            style={{ zIndex: entries.length - start - offset }}
            className="absolute inset-0 touch-pinch-zoom rounded-card will-change-transform select-none [-webkit-touch-callout:none] data-[place=top]:pointer-events-auto data-[place=top]:cursor-grab data-[place=top]:active:cursor-grabbing flat:touch-[pan-y_pinch-zoom] [@media(max-height:16.49rem)]:touch-[pan-y_pinch-zoom]"
          >
            <CardFace
              item={card}
              playing={start + offset === index}
              needed={urgencyOf(start + offset - index)}
            />
          </DeckParts.Card>
        ))}
      </div>
      <div className="grid transition-opacity group-inert/deck:opacity-60 grid-cols-[minmax(0,1fr)_72px_84px_72px_minmax(0,1fr)] items-end justify-items-center wide:grid-cols-[64px_72px_84px_72px_64px] wide:justify-center narrow:grid-cols-[minmax(0,1fr)_60px_68px_60px_minmax(0,1fr)] tiny:grid-cols-5">
        <DeckParts.Undo aria-keyshortcuts="Backspace" className={`${dockButton} text-sub`}>
          <span className={smallKey}>
            <UndoIcon />
          </span>
          戻す
        </DeckParts.Undo>
        <DeckParts.Pass aria-keyshortcuts="ArrowLeft" className={dockButton}>
          <span className={`${bigKey} motion-safe:group-data-[armed=pass]/deck:scale-110`}>
            <PassIcon />
            <span data-fill className={`${fill} bg-ink`}>
              <PassIcon />
            </span>
          </span>
          見送る
        </DeckParts.Pass>
        <DeckParts.Like
          aria-keyshortcuts="ArrowRight"
          className={`${dockButton} col-start-4 text-trade`}
        >
          <span className={`${bigKey} motion-safe:group-data-[armed=like]/deck:scale-110`}>
            <SwapIcon />
            <span data-fill className={`${fill} bg-trade`}>
              <SwapIcon />
            </span>
          </span>
          ほしい
        </DeckParts.Like>
        <DeckParts.Detail aria-keyshortcuts="ArrowUp" className={`${dockButton} text-sub`}>
          <span className={smallKey}>
            <DetailIcon />
          </span>
          詳細
        </DeckParts.Detail>
      </div>
    </DeckParts.Root>
  );
}
