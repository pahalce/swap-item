import { createParts } from "@ui-sdk/react/primitive";
import { memo } from "react";
import type { ReactNode } from "react";
import { nameOf } from "./client.ts";
import type { DealtCard } from "./client.ts";
import { CheckIcon, DetailIcon, PassIcon, SwapIcon, UndoIcon } from "./icons.tsx";
import { Media } from "./media.tsx";
import type { Decision } from "./motion.ts";
import { swipeDeck } from "./swipe-deck.ts";
import { linkOf, wishOf } from "./words.ts";

const Parts = createParts(swipeDeck, {
  root: "div",
  card: "article",
  pass: "button",
  like: "button",
  undo: "button",
  detail: "button",
});

export type DeckItem = { key: string; card: DealtCard; decision: Decision | null };

// Decided cards stay a while: a few may still be in the air during fast swiping.
const keptBehind = 6;
const keptAhead = 4;

export function Reasons({ card }: { card: DealtCard }) {
  const [link, wish] = [linkOf(card), wishOf(card)];
  return (
    <>
      {link ? (
        <p data-reason="link">
          <SwapIcon />
          {link}
        </p>
      ) : null}
      {wish ? (
        <p data-reason="wish">
          <CheckIcon />
          {wish}
        </p>
      ) : null}
    </>
  );
}

const CardFace = memo(function CardFace({
  item,
  playing,
  eager,
}: {
  item: DealtCard;
  playing: boolean;
  eager: boolean;
}) {
  return (
    <>
      <div data-face>
        <div data-photo>
          <Media item={item} playing={playing} eager={eager} />
        </div>
        <div data-caption>
          <Reasons card={item} />
          <h2>{nameOf(item)}</h2>
          {item.title && item.description ? <p data-about>{item.description}</p> : null}
        </div>
      </div>
      <span data-veil aria-hidden="true" />
      <span data-stamp="like" aria-hidden="true">
        交換したい
      </span>
      <span data-stamp="pass" aria-hidden="true">
        見送る
      </span>
    </>
  );
});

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
  const start = Math.max(0, index - keptBehind);
  return (
    <Parts.Root
      entries={entries}
      index={index}
      onDecide={({ key, decision }) => onDecide(key, decision)}
      onUndo={(key) => onUndo(key)}
      onOpenCard={(key) => onOpen(key)}
      onHoldingChange={onHoldingChange}
      hint={hint}
      role="group"
      inert={loading}
      aria-busy={loading}
      aria-label="交換候補のカード"
    >
      <div data-stage>
        {index >= entries.length ? empty : null}
        {entries.slice(start, index + keptAhead).map(({ key, card }, offset) => (
          <Parts.Card key={key} value={key} style={{ zIndex: entries.length - start - offset }}>
            <CardFace
              item={card}
              playing={start + offset === index}
              eager={start + offset <= index + 1}
            />
          </Parts.Card>
        ))}
      </div>
      {/* The middle is left for the item the user gives (app.tsx). */}
      <div data-dock>
        <Parts.Undo data-size="small" aria-keyshortcuts="Backspace">
          <span data-key>
            <UndoIcon />
          </span>
          戻す
        </Parts.Undo>
        <Parts.Pass aria-keyshortcuts="ArrowLeft">
          <span data-key>
            <PassIcon />
            <span data-fill>
              <PassIcon />
            </span>
          </span>
          見送る
        </Parts.Pass>
        <Parts.Like aria-keyshortcuts="ArrowRight">
          <span data-key>
            <SwapIcon />
            <span data-fill>
              <SwapIcon />
            </span>
          </span>
          交換したい
        </Parts.Like>
        <Parts.Detail data-size="small" aria-keyshortcuts="ArrowUp">
          <span data-key>
            <DetailIcon />
          </span>
          詳細
        </Parts.Detail>
      </div>
    </Parts.Root>
  );
}
