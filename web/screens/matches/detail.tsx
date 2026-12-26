import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { MatchesData } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { BackIcon } from "../../ui/icons.tsx";
import { announce } from "../../ui/announce.ts";
import { brief, nameOf } from "../../ui/item.ts";
import { toaster } from "../../ui/toast.tsx";
import { morph } from "../../ui/morph.ts";
import { Link, useNavigation } from "../../ui/navigation.tsx";
import { failureOf } from "../../request-error.ts";
import { endFirstSight, isFirstSight } from "./first-sight.ts";
import { othersDecided, stateOf } from "./model.ts";
import type { Decision, State } from "./model.ts";
import { Question } from "./question.tsx";
import type { Reply } from "./question.tsx";
import { Result } from "./result.tsx";
import type { MatchesStore } from "./store.ts";
import { othersHaveDecided } from "./words.ts";

const askEveryMs = 15_000;
const failedElsewhere = {
  unsent: "への返事を送れませんでした",
  unconfirmed: "への返事が届いたか確かめられませんでした",
  overtaken: "の相手が先に決めました。あなたの返事はまだ届いていません",
};
const never = () => false;

const nothingToWatch = () => () => undefined;

function useFirstSight(id: string, state: State | null) {
  const first = useSyncExternalStore(
    nothingToWatch,
    () => state !== null && isFirstSight(id, state),
    never,
  );
  useEffect(() => {
    if (state) {
      return () => endFirstSight(id, state);
    }
  }, [id, state]);
  return first;
}

export function MatchDetail({
  id,
  data,
  store,
  onAnswered,
}: {
  id: string;
  data: MatchesData;
  store: MatchesStore;
  onAnswered: () => void;
}) {
  const offer = data.offers.find((candidate) => candidate.id === id);
  const state = offer ? stateOf(offer) : null;
  const [answered, setAnswered] = useState<State | null>(null);
  const [first] = useState(state);
  const fresh = useFirstSight(id, state);
  const busy = useRef(never);
  const { go, reload } = useNavigation();
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const invited = state === "unanswered" && offer !== undefined && othersDecided(offer);
  const [invitedAtFirst] = useState(invited);
  useEffect(() => {
    if (invited && !invitedAtFirst) {
      announce(othersHaveDecided);
    }
  }, [invited, invitedAtFirst]);

  useEffect(() => {
    toaster.dismiss(`answer-${id}`);
  }, [id]);

  const undecidedByOthers = state === "unanswered" || state === "waiting";
  useEffect(() => {
    if (!undecidedByOthers) {
      return;
    }
    const ask = () => {
      if (document.visibilityState === "visible" && !busy.current()) {
        store.load(() => !busy.current()).catch(() => undefined);
      }
    };
    ask();
    const asking = setInterval(ask, askEveryMs);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(asking);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [store, undecidedByOthers]);

  const approvals = offer?.approvals;
  const name = offer ? brief(nameOf(offer.receive), 20) : "";
  const answer = useCallback(
    async (decision: Decision): Promise<Reply> => {
      const unanswered = (reply: keyof typeof failedElsewhere) => {
        if (!here.current) {
          toaster.error(`「${name}」${failedElsewhere[reply]}`, {
            id: `answer-${id}`,
            duration: Infinity,
            action: { label: "開く", onAction: () => go(`/items/proposals/${id}`) },
          });
        }
        return reply;
      };
      toaster.dismiss(`answer-${id}`);
      const sent = await store.answer(id, decision).catch(failureOf);
      if (sent === "signed_out" && here.current) {
        reload();
        return "leaving";
      }
      const shown = typeof sent === "string" ? await store.peek().catch(() => null) : sent;
      const now = shown?.data.offers.find((candidate) => candidate.id === id);
      if (!shown || !now) {
        return unanswered("unconfirmed");
      }
      const next = stateOf(now);
      if (next === "unanswered") {
        shown.show();
        return unanswered(now.approvals === approvals ? "unsent" : "overtaken");
      }
      onAnswered();
      if (!here.current) {
        shown.show();
        return "arrived";
      }
      morph(() => {
        shown.show();
        setAnswered(next);
        document.documentElement.scrollTop = 0;
      });
      return "arrived";
    },
    [approvals, go, id, name, onAnswered, reload, setAnswered, store],
  );
  const onBusyChange = useCallback((next: () => boolean) => {
    busy.current = next;
  }, []);

  if (!offer || !state) {
    return <MissingMatch />;
  }
  return (
    <div className={`mx-auto ${state === "unanswered" ? "max-w-924" : "tablet:max-w-520"}`}>
      <p className="mt-6 mb-8 max-tablet:mt-0 max-tablet:mb-2">
        <Link
          href="/items/proposals"
          ready
          className="-ml-4 inline-flex min-h-44 items-center gap-4 pr-10 text-body text-sub hover:text-ink"
        >
          <BackIcon />
          マッチ
        </Link>
      </p>
      {state === "unanswered" ? (
        <Question
          offer={offer}
          data={data}
          fresh={fresh}
          onAnswer={answer}
          onBusyChange={onBusyChange}
        />
      ) : (
        <Result
          offer={offer}
          data={data}
          justChanged={state !== first}
          scene={fresh ? (answered === state ? "answered" : "arriving") : "quiet"}
        />
      )}
    </div>
  );
}

function MissingMatch() {
  return (
    <section className="mx-auto mt-64 max-w-520 rounded-card bg-card p-32 max-tablet:mt-28 max-tablet:p-22">
      <h1 tabIndex={-1} className="text-page">
        マッチが見つかりません
      </h1>
      <p className="mt-6 mb-20 text-body text-sub">
        品が削除されたか、別のアカウントのマッチです。
      </p>
      <div className="flex flex-wrap gap-10">
        <Link href="/items/proposals" ready className={buttonStyle("ink")}>
          マッチの一覧
        </Link>
        <a href="/account" className={buttonStyle("quiet")}>
          アカウントを確認
        </a>
      </div>
    </section>
  );
}
