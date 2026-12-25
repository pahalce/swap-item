import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
import { useState } from "react";
import { nameOf } from "./client.ts";
import type { Card } from "./client.ts";
import { SwapIcon } from "./icons.tsx";
import { Media } from "./media.tsx";
import type { Match } from "./session.ts";

// Keeps the last value on screen while its sheet animates out.
function useLast<T>(value: T | null) {
  const [last, setLast] = useState(value);
  if (value && value !== last) {
    setLast(value);
  }
  return value ?? last;
}

export function DetailSheet({ card, onClose }: { card: Card | null; onClose: () => void }) {
  const shown = useLast(card);
  return (
    <Drawer open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <DrawerBackdrop />
      <DrawerContent initialFocus="content">
        <div data-grip aria-hidden="true" />
        {shown ? (
          <div data-scroll>
            {shown.video ? (
              <video
                data-drawer-no-drag
                src={shown.video + "#t=0.001"}
                controls
                playsInline
                preload="metadata"
                aria-label={`${nameOf(shown)}の動画`}
              />
            ) : null}
            <DrawerTitle>{nameOf(shown)}</DrawerTitle>
            <DrawerDescription>
              {shown.title
                ? (shown.description ?? "説明はありません。")
                : "詳しい説明はありません。"}
            </DrawerDescription>
            <ul data-tags aria-label="タグ">
              {shown.tags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <DrawerClose data-button="quiet">閉じる</DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}

export function LikesSheet({
  likes,
  onRemove,
}: {
  likes: ReadonlyArray<Card>;
  onRemove: (card: Card) => void;
}) {
  return (
    <Drawer>
      <DrawerTrigger data-likes aria-label={`交換候補 ${likes.length}件`}>
        <SwapIcon />
        <span key={likes.length} data-count>
          {likes.length}
        </span>
      </DrawerTrigger>
      <DrawerBackdrop />
      <DrawerContent initialFocus="content">
        <div data-grip aria-hidden="true" />
        <div data-scroll>
          <DrawerTitle>交換候補</DrawerTitle>
          <DrawerDescription>
            {likes.length
              ? "15分ごとの探索で、この中の品と交換できる組み合わせを探します。"
              : "気になる品を右にスワイプすると、ここに入ります。"}
          </DrawerDescription>
          <ul data-list>
            {likes.map((card) => (
              <li key={card.id}>
                <span data-thumb>
                  <Media item={card} />
                </span>
                <span data-title>{nameOf(card)}</span>
                <button
                  type="button"
                  data-button="quiet"
                  aria-label={`${nameOf(card)}を候補から外す`}
                  onClick={() => onRemove(card)}
                >
                  外す
                </button>
              </li>
            ))}
          </ul>
        </div>
        <DrawerClose data-button="quiet">閉じる</DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}

export function MatchDialog({
  match,
  offer,
  onClose,
}: {
  match: Match | null;
  offer: Card | null;
  onClose: () => void;
}) {
  const shown = useLast(match);
  if (!shown || !offer) {
    return null;
  }
  const direct = shown.participants === 2;
  return (
    <Dialog
      open={match !== null}
      // The next swipe can land here just as this opens.
      closeOnOutsidePress={false}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogBackdrop />
      <DialogContent initialFocus="content">
        {/* The two items trade places: mine leaves from my side, theirs arrives from
            the side their card was thrown to. */}
        <div data-swap aria-hidden="true">
          <span data-tile="theirs">
            <Media item={shown.card} />
          </span>
          <span data-tile="mine">
            <Media item={offer} />
          </span>
          <span data-ring />
          <span data-badge>
            <SwapIcon />
          </span>
        </div>
        <div data-words>
          <DialogTitle>
            {direct ? "相手も希望しています" : `${shown.participants}人でつながりました`}
          </DialogTitle>
          <DialogDescription>
            {direct
              ? `「${nameOf(shown.card)}」の持ち主は、あなたの「${nameOf(offer)}」を希望しています。`
              : `あなたを含む${shown.participants}人の希望が、輪になってつながりました。`}
            次の探索で交換の提案が届く見込みです。成立には全員の承認が必要です。
          </DialogDescription>
        </div>
        <DialogClose data-button="primary">続ける</DialogClose>
      </DialogContent>
    </Dialog>
  );
}
