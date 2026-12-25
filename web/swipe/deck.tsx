import { createParts } from "@ui-sdk/react/primitive";
import { memo } from "react";
import type { ReactNode } from "react";
import { nameOf } from "./client.ts";
import type { Card } from "./client.ts";
import { InfoIcon, PassIcon, SwapIcon, UndoIcon } from "./icons.tsx";
import { Media } from "./media.tsx";
import type { Decision } from "./motion.ts";
import { swipeDeck } from "./swipe-deck.ts";

const Parts = createParts(swipeDeck, {
  root: "div",
  card: "article",
  pass: "button",
  like: "button",
  undo: "button",
});

export type DeckItem = { key: string; card: Card; decision: Decision | null };

// Decided cards stay a while: a few may still be in the air during fast swiping.
const keptBehind = 6;
const keptAhead = 4;

const CardFace = memo(function CardFace({
  item,
  playing,
  eager,
}: {
  item: Card;
  playing: boolean;
  eager: boolean;
}) {
  return (
    <>
      <div data-face>
        <Media item={item} playing={playing} eager={eager} />
        <div data-caption>
          <h2>{nameOf(item)}</h2>
          {item.title && item.description ? <p>{item.description}</p> : null}
          <ul aria-label="タグ">
            {item.tags.slice(0, 4).map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        </div>
        <button type="button" data-more aria-label={`${nameOf(item)}の詳細`}>
          <InfoIcon />
        </button>
        <span data-veil aria-hidden="true" />
      </div>
      <span data-stamp="like" aria-hidden="true">
        <SwapIcon />
        交換したい
      </span>
      <span data-stamp="pass" aria-hidden="true">
        <PassIcon />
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
      <div data-actions>
        <Parts.Pass aria-label="見送る" aria-keyshortcuts="ArrowLeft">
          <span data-fill />
          <PassIcon />
        </Parts.Pass>
        <Parts.Undo aria-label="ひとつ戻す" aria-keyshortcuts="Backspace">
          <UndoIcon />
        </Parts.Undo>
        <Parts.Like aria-label="交換したい" aria-keyshortcuts="ArrowRight">
          <span data-fill />
          <SwapIcon />
        </Parts.Like>
      </div>
      <p data-keys aria-hidden="true">
        <kbd>←</kbd> 見送る <kbd>→</kbd> 交換したい <kbd>↑</kbd> 詳細 <kbd>Backspace</kbd> 戻す
      </p>
    </Parts.Root>
  );
}
