import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { MatchesData, Offer } from "../../contract.ts";
import { doubleTapMs } from "../../ui/double-tap.ts";
import { Problem } from "../../ui/problem.tsx";
import { Clauses, clausesOf } from "../../ui/clauses.tsx";
import { PassIcon } from "../../ui/icons.tsx";
import { detailsOf, nameOf, quoted } from "../../ui/item.ts";
import { Letter, Showcase, Thumbnail } from "../../ui/picture.tsx";
import { Seal } from "../../ui/seal.tsx";
import { Tags } from "../../ui/tags.tsx";
import { Confirmation } from "./confirmation.tsx";
import { othersDecided } from "./model.ts";
import type { Decision } from "./model.ts";
import { travels } from "../../ui/travels.ts";
import { Between } from "./pair.tsx";
import { Slide } from "./slide.tsx";
import type { SlideHandle } from "./slide.tsx";
import { WholeItemButton } from "./whole-item.tsx";
import {
  consequenceOf,
  final,
  handover,
  othersHaveDecided,
  overtaken,
  unconfirmed,
  unsent,
} from "./words.ts";

const problems = { unsent, unconfirmed, overtaken };
export type Reply = "arrived" | "leaving" | keyof typeof problems;

export function Question({
  offer,
  data,
  fresh,
  onAnswer,
  onBusyChange,
}: {
  offer: Offer;
  data: MatchesData;
  fresh: boolean;
  onAnswer: (decision: Decision) => Promise<Reply>;
  onBusyChange: (busy: () => boolean) => void;
}) {
  const { give, receive } = offer;
  const decided = othersDecided(offer);
  const consequence = consequenceOf(offer, data.offers);
  const about = detailsOf(receive);

  const [sending, setSending] = useState<"slide" | "dialog" | null>(null);
  const [problem, setProblem] = useState<{ text: string; at: Decision | "page" } | null>(null);
  const slide = useRef<SlideHandle>(null);
  const page = useRef<HTMLDivElement>(null);
  const opened = useRef(-Infinity);
  const inFlight = useRef(false);
  const looking = useRef(false);

  useEffect(() => {
    onBusyChange(
      () =>
        inFlight.current ||
        looking.current ||
        slide.current?.held() === true ||
        page.current?.querySelector(":popover-open") !== null,
    );
    return () => onBusyChange(() => false);
  }, [onBusyChange]);
  useEffect(() => {
    if (fresh) {
      slide.current?.hint();
    }
  }, [fresh]);

  const send = useCallback(
    async (decision: Decision, from: "slide" | "dialog") => {
      if (inFlight.current) {
        return;
      }
      inFlight.current = true;
      flushSync(() => {
        setSending(from);
        setProblem(null);
      });
      const reply = await onAnswer(decision);
      if (reply === "arrived" || reply === "leaving") {
        return;
      }
      inFlight.current = false;
      const confirming = document.getElementById(decision)?.matches(":popover-open");
      setSending(null);
      setProblem({ text: problems[reply], at: confirming ? decision : "page" });
      slide.current?.reset();
    },
    [onAnswer],
  );
  const onLookingChange = (open: boolean) => {
    looking.current = open;
  };
  const problemIn = (place: Decision | "page") => (problem?.at === place ? problem.text : "");
  const onToggle = (at: number | null) => {
    opened.current = at ?? -Infinity;
    setProblem(null);
  };
  const failed = problemIn("page");
  const moves = (role: "receive" | "give") =>
    sending === "slide" ? undefined : travels(role, offer.id);

  return (
    <div
      ref={page}
      aria-busy={sending !== null}
      onClickCapture={(event) => {
        if (inFlight.current || event.timeStamp - opened.current < doubleTapMs) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className="tablet:grid tablet:grid-cols-[minmax(0,1fr)_minmax(0,400px)] tablet:grid-rows-[auto_auto_auto_1fr] tablet:gap-x-36"
    >
      <header className="max-tablet:mb-10 tablet:col-start-2 tablet:pt-8 tablet:pb-24">
        <h1 tabIndex={-1} className="text-title tablet:text-hero">
          この交換でどうですか？
        </h1>
        {decided ? (
          <p className="mt-8 flex items-center gap-7 font-display text-body font-bold text-trade">
            <Seal label="済" size="small" />
            {othersHaveDecided}
          </p>
        ) : null}
      </header>
      <article
        data-surface
        className="relative rounded-card bg-card p-8 wrap-anywhere tablet:col-start-1 tablet:row-span-full tablet:row-start-1 tablet:self-start"
      >
        <div
          style={moves("receive")}
          className={`grid aspect-4/3 w-full ${decided ? "max-h-[15svh] max-tablet:low:max-h-[13svh]" : "max-h-[22svh] max-tablet:short:max-h-[18svh]"} overflow-hidden rounded-photo bg-well text-[min(5rem,100px)] tablet:aspect-square tablet:max-h-[62svh] max-tablet:flat:max-h-[60svh]`}
        >
          <Showcase item={receive} fit="cover" fallback={<Letter item={receive} />} />
        </div>
        <div className="px-12 pt-10 pb-8 tablet:pt-14 tablet:pb-12">
          <div className="flex items-center justify-between">
            <small className="font-display text-label font-bold text-sub">受け取る</small>
            <WholeItemButton item={receive} onOpenChange={onLookingChange} />
          </div>
          <h2 className="text-title scripted:max-tablet:name-lines-2 scripted:max-tablet:low:name-lines-1 max-tablet:short:text-subtitle">
            {nameOf(receive)}
          </h2>
          {about ? (
            <p
              className={`mt-4 text-body whitespace-pre-line text-sub ${failed ? "scripted:max-tablet:hidden" : "scripted:max-tablet:line-clamp-2"} ${decided ? "scripted:max-tablet:low:hidden" : ""}`}
            >
              {about}
            </p>
          ) : null}
          <Tags tags={receive.tags} className="mt-12 scripted:max-tablet:hidden" />
        </div>
      </article>
      <article
        data-surface
        className="relative flex items-center gap-14 rounded-track bg-card p-8 pr-14 wrap-anywhere max-tablet:mt-6 tablet:col-start-2 tablet:p-10"
      >
        <Between
          live
          className="absolute -top-21 right-28 size-36 rotate-90 text-[min(1.25rem,26px)] ring-4 ring-card tablet:top-1/2 tablet:right-auto tablet:-left-36 tablet:-mt-18 tablet:rotate-0 tablet:ring-4 tablet:ring-paper"
        />
        <span
          data-give
          style={moves("give")}
          className="size-48 flex-none overflow-hidden rounded-tile bg-well tablet:size-64"
        >
          <Thumbnail item={give} />
        </span>
        <div>
          <small className="block font-display text-label font-bold text-sub">渡す</small>
          <h2 className="text-base scripted:name-lines-2 scripted:max-tablet:low:name-lines-1">
            {nameOf(give)}
          </h2>
        </div>
      </article>
      <section
        aria-label="返事"
        className="sticky bottom-0 z-3 -mx-18 mt-12 grid grid-cols-[max(76px,4.75rem)_minmax(0,1fr)] gap-x-8 bg-linear-[transparent,var(--color-paper)_22px] px-18 pt-26 max-tablet:low:pt-14 pb-[calc(12px+env(safe-area-inset-bottom,0px))] max-tablet:max-h-screen max-tablet:[@media(max-height:28.6875rem)]:static max-tablet:[@media(max-height:28.6875rem)]:pt-0 tablet:static tablet:col-start-2 tablet:mx-0 tablet:mt-24 tablet:content-start tablet:bg-none tablet:p-0 tiny:static tiny:grid-cols-1 tiny:gap-y-8 tiny:pt-0"
      >
        <p className="col-span-full mx-4 mb-8 text-center text-note text-balance text-sub">
          {failed ? null : <Clauses of={consequence} />}
          <strong className="inline-block font-bold text-ink">{final}</strong>
          {failed ? null : <Clauses of={handover} />}
        </p>
        <Problem
          text={failed}
          className="col-span-full mb-10 tablet:order-last tablet:mt-10 tablet:mb-0"
        />
        <button
          type="button"
          popoverTarget="decline"
          aria-disabled={sending !== null}
          className="grid min-h-72 place-content-center justify-items-center gap-4 rounded-track bg-card font-display text-label font-bold transition-transform hover:bg-paper pressed:scale-97 aria-disabled:opacity-40 mouse:hover:bg-card/60"
        >
          <PassIcon className="text-[min(1.5rem,32px)]" />
          交換しない
        </button>
        <Slide
          ref={slide}
          offer={offer}
          sent={sending === "slide"}
          busy={sending !== null}
          popover="approve"
          onArrive={() => void send("approve", "slide")}
        />
        <Confirmation
          id={offer.id}
          decision="approve"
          sending={sending !== null}
          problem={problemIn("approve")}
          onToggle={onToggle}
          onSubmit={() => void send("approve", "dialog")}
          question={{
            title: "この交換に決めますか？",
            notes: [
              [`${quoted(give)}を渡して`, `${quoted(receive)}を受け取ります。`],
              clausesOf(consequence),
              handover,
            ],
            button: "交換する",
          }}
        />
        <Confirmation
          id={offer.id}
          decision="decline"
          sending={sending !== null}
          problem={problemIn("decline")}
          onToggle={onToggle}
          onSubmit={() => void send("decline", "dialog")}
          question={{
            title: "交換しないと決めますか？",
            notes: ["このマッチは終わります。", "この組み合わせは、スワイプにもう出ません。"],
            button: "交換しない",
          }}
        />
      </section>
    </div>
  );
}
