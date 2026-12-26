import { useEffect, useImperativeHandle, useRef } from "react";
import type { Ref } from "react";
import type { Offer } from "../../contract.ts";
import { Thumbnail } from "../../ui/picture.tsx";
import { travels } from "../../ui/travels.ts";
import { createSlide, partsOf } from "./slide-engine.ts";

export type SlideHandle = { reset: () => void; held: () => boolean; hint: () => void };

const seat =
  "absolute inset-y-0 my-auto size-58 overflow-hidden rounded-tile bg-well text-[min(1.125rem,32px)]";
const word = "col-start-1 row-start-1";

export function Slide({
  offer,
  sent,
  busy,
  popover,
  onArrive,
  ref,
}: {
  offer: Offer;
  sent: boolean;
  busy: boolean;
  popover: string;
  onArrive: () => void;
  ref: Ref<SlideHandle>;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const engine = useRef<ReturnType<typeof createSlide>>(null);
  const arrive = useRef(onArrive);
  useEffect(() => {
    arrive.current = onArrive;
  }, [onArrive]);
  useEffect(() => {
    const parts = button.current && partsOf(button.current);
    if (!parts) {
      return;
    }
    const slide = createSlide(parts, () => arrive.current());
    engine.current = slide;
    return () => {
      engine.current = null;
      slide.destroy();
    };
  }, []);
  useImperativeHandle(ref, () => ({
    reset: () => engine.current?.reset(),
    held: () => engine.current?.held() ?? false,
    hint: () => engine.current?.hint(),
  }));
  return (
    <button
      ref={button}
      type="button"
      popoverTarget={popover}
      data-sent={busy ? "" : undefined}
      className="group/slide relative grid min-h-72 w-full touch-pan-y place-items-center overflow-hidden rounded-track bg-card font-display text-body font-bold text-trade shadow-[inset_0_0_0_2px_var(--color-trade),0_10px_24px_-16px_var(--color-trade)] data-armed:text-card mouse:bg-trade mouse:text-card hover:bg-trade-deep"
    >
      <span data-fill className="absolute inset-0 bg-trade opacity-0 mouse:bg-trade-deep" />
      <span
        style={sent ? travels("receive", offer.id) : undefined}
        className={`${seat} right-7 opacity-55 transition-opacity duration-160 ease-out group-data-armed/slide:opacity-100 group-data-dragging/slide:opacity-100 mouse:opacity-100 mouse:ring-3 mouse:ring-card max-[22.5rem]:hidden`}
      >
        <Thumbnail item={offer.receive} />
      </span>
      <span
        data-label
        className="z-1 grid place-items-center px-68 py-8 text-center max-[22.5rem]:pr-10"
      >
        <span
          className={`${word} group-data-armed/slide:invisible group-data-sent/slide:invisible`}
        >
          <span className="hidden slidable:inline-block">スライドで</span>
          <span className="inline-block">交換する</span>
        </span>
        <span
          aria-hidden="true"
          className={`${word} invisible group-data-armed/slide:visible group-data-sent/slide:invisible`}
        >
          <span className="inline-block">離すと</span>
          <span className="inline-block">決まります</span>
        </span>
        <span className={`${word} invisible group-data-sent/slide:visible`}>送っています</span>
      </span>
      <span
        data-knob
        style={sent ? travels("give", offer.id) : undefined}
        className={`${seat} left-7 z-2 cursor-grab ring-3 ring-card shadow-[0_6px_14px_-4px_#14161c80] transition-[scale] motion-safe:group-data-held/slide:scale-95 group-data-dragging/slide:cursor-grabbing motion-safe:group-data-dragging/slide:scale-104 motion-safe:group-data-dragging/slide:group-data-armed/slide:scale-100`}
      >
        <Thumbnail item={offer.give} />
      </span>
    </button>
  );
}
