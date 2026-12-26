import { announce } from "@ui-sdk/core";
import { createToaster } from "@ui-sdk/react/toast";
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { nameOf, RequestError } from "./client.ts";
import type { Card, Client, DealtCard, LikedCard, PageData } from "./client.ts";
import type { Decision } from "./motion.ts";
import { fresh, lastChoiceOf, reduce, returnsToLikes, stands } from "./session-state.ts";

export type Match = { card: DealtCard; proposalId: string };

const refillBelow = 6;
const throwVisibleMs = 320;
const retryMs = 4000;
export const toaster = createToaster();

const brief = (name: string) => (name.length > 20 ? `${name.slice(0, 20)}…` : name);

const nothingLeftToUndo = (error: unknown) =>
  error instanceof RequestError && error.failure === "unavailable";

function explain(error: unknown, card: Card | null) {
  const failure = error instanceof RequestError ? error.failure : "offline";
  if (failure === "signed_out") {
    toaster.error("ログインの有効期限が切れました", {
      id: "signed-out",
      duration: Infinity,
      action: { label: "ログイン", onAction: () => location.reload() },
    });
  } else if (failure === "no_offer") {
    toaster.error("この渡す品は、もう交換に出せません", {
      id: "no-offer",
      duration: Infinity,
      action: { label: "選び直す", onAction: () => location.assign("/items/swipe") },
    });
  } else if (failure === "unavailable") {
    toaster(
      card
        ? `「${brief(nameOf(card))}」は交換済みか、公開が終わっています`
        : "読み込めませんでした",
    );
  } else {
    toaster.error(
      card ? "送れませんでした。このカードはもう一度出てきます" : "通信できませんでした",
      {
        id: "offline",
      },
    );
  }
  return failure;
}

function remains(card: Card, proposalId: string) {
  toaster(`「${brief(nameOf(card))}」とのマッチは残っています`, {
    action: {
      label: "見る",
      onAction: () => location.assign(`/items/proposals/${proposalId}`),
    },
  });
}

export function useSwipeSession(data: PageData, client: Client) {
  const [state, dispatch] = useReducer(reduce, {
    offerId: data.offerId,
    entries: fresh(data.deck?.cards ?? []),
    index: 0,
    hasMore: data.deck?.hasMore ?? false,
    hasPassed: data.deck?.hasPassed ?? false,
    likes: data.deck?.likes ?? [],
  });
  const [matches, setMatches] = useState<ReadonlyArray<Match>>([]);
  const [made, setMade] = useState<ReadonlySet<string>>(new Set());
  const [picked, setPicked] = useState<string | null>(null);
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);
  const queue = useRef(new Map<string, Promise<unknown>>());
  const inOrderPerCard = useCallback(<T>(id: string, run: () => Promise<T>) => {
    const next = (queue.current.get(id) ?? Promise.resolve()).then(run, run);
    queue.current.set(id, next);
    return next;
  }, []);

  const choices = useRef(0);

  const decide = useCallback(
    (key: string, decision: Decision) => {
      const { entries, index, offerId } = latest.current;
      const entry = entries[index];
      if (entry?.key !== key || !offerId) {
        return;
      }
      const choice = ++choices.current;
      dispatch({ type: "decided", key, decision, choice });
      const { card } = entry;
      const next = entries[index + 1];
      announce(
        `${nameOf(card)}を${decision === "like" ? "「ほしい」に入れました" : "見送りました"}。${next ? `次は${nameOf(next.card)}` : "これで最後です"}`,
      );
      const flown = new Promise((resolve) => {
        setTimeout(resolve, throwVisibleMs);
      });
      inOrderPerCard(card.id, () =>
        client.decide({ itemId: offerId, targetId: card.id, decision }),
      ).then(
        async (match) => {
          if (decision === "pass") {
            if (match && !card.wanted) {
              remains(card, match.proposalId);
              dispatch({
                type: "reliked",
                card: { ...card, proposalId: match.proposalId, ended: false },
              });
            }
            return;
          }
          await flown;
          const listed = latest.current.likes.some(({ id }) => id === card.id);
          if (match && listed && stands(latest.current, key, choice)) {
            dispatch({ type: "matched", id: card.id, proposalId: match.proposalId });
            setMatches((all) => [...all, { card, proposalId: match.proposalId }]);
            if (!card.wanted) {
              setMade((all) => new Set(all).add(card.id));
            }
          }
        },
        (error: unknown) => {
          if (!stands(latest.current, key, choice)) {
            return;
          }
          if (explain(error, card) === "unavailable") {
            dispatch({ type: "unliked", id: card.id });
          } else {
            dispatch({ type: "returned", card, choice });
          }
        },
      );
    },
    [client, inOrderPerCard],
  );

  const undo = useCallback(
    (key: string) => {
      const { entries, index, offerId } = latest.current;
      const entry = entries[index - 1];
      if (entry?.key !== key || !entry.decision || !offerId) {
        return;
      }
      const { card, decision } = entry;
      const choice = ++choices.current;
      dispatch({ type: "undone", key, choice });
      setMatches((all) => all.filter((match) => match.card.id !== card.id));
      setMade((all) => new Set([...all].filter((id) => id !== card.id)));
      announce(`${nameOf(card)}に戻しました`);
      inOrderPerCard(card.id, () =>
        client.undo({ itemId: offerId, targetId: card.id, decision }),
      ).then(
        (match) => {
          if (!match) {
            return;
          }
          remains(card, match.proposalId);
          if (!card.wanted) {
            dispatch({
              type: "reliked",
              card: { ...card, proposalId: match.proposalId, ended: false },
            });
            setMade((all) => new Set(all).add(card.id));
          }
        },
        (error: unknown) => {
          if (!nothingLeftToUndo(error)) {
            explain(error, null);
            if (returnsToLikes(latest.current, { id: card.id, decision, choice })) {
              dispatch({ type: "reliked", card: { ...card, proposalId: null, ended: false } });
            }
          }
        },
      );
    },
    [client, inOrderPerCard],
  );

  const unlike = useCallback(
    (card: LikedCard) => {
      const { offerId } = latest.current;
      if (!offerId) {
        return;
      }
      const choice = lastChoiceOf(latest.current, card.id);
      dispatch({ type: "unliked", id: card.id });
      setMade((all) => new Set([...all].filter((id) => id !== card.id)));
      inOrderPerCard(card.id, () =>
        client.undo({ itemId: offerId, targetId: card.id, decision: "like" }),
      ).then(
        (match) => {
          if (match) {
            remains(card, match.proposalId);
            dispatch({ type: "reliked", card: { ...card, proposalId: match.proposalId } });
          }
        },
        (error: unknown) => {
          if (!nothingLeftToUndo(error)) {
            explain(error, null);
            if (returnsToLikes(latest.current, { id: card.id, decision: "like", choice })) {
              dispatch({ type: "reliked", card });
            }
          }
        },
      );
    },
    [client, inOrderPerCard],
  );

  const asked = useRef(0);
  const deal = useCallback(
    async (offerId: string, before?: () => Promise<void>) => {
      const ticket = ++asked.current;
      setPicked(offerId);
      try {
        await Promise.allSettled(queue.current.values());
        await before?.();
        const deck = await client.deck(offerId);
        if (ticket === asked.current) {
          dispatch({ type: "dealt", offerId, deck });
          history.replaceState(null, "", "?" + new URLSearchParams({ item: offerId }));
        }
      } catch (error) {
        explain(error, null);
      } finally {
        if (ticket === asked.current) {
          setPicked(null);
        }
      }
    },
    [client],
  );
  const changeOffer = useCallback((offerId: string) => void deal(offerId), [deal]);
  const startOver = useCallback(() => {
    const { offerId } = latest.current;
    if (offerId) {
      void deal(offerId, () => client.reset());
    }
  }, [client, deal]);

  const { hasMore, offerId } = state;
  const dealtCount = state.entries.length;
  const runningLow = hasMore && dealtCount - state.index < refillBelow;
  useEffect(() => {
    if (!offerId || !runningLow) {
      return;
    }
    let current = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const refill = async () => {
      await Promise.allSettled(queue.current.values());
      try {
        const deck = await client.deck(offerId);
        if (current) {
          dispatch({ type: "refilled", offerId, deck });
        }
      } catch (error) {
        if (current && explain(error, null) === "offline") {
          retry = setTimeout(() => void refill(), retryMs);
        }
      }
    };
    void refill();
    return () => {
      current = false;
      clearTimeout(retry);
    };
  }, [client, offerId, runningLow, dealtCount]);

  const closeMatch = useCallback(() => setMatches((all) => all.slice(1)), []);
  return {
    ...state,
    hasPassed: state.hasPassed || state.entries.some(({ decision }) => decision === "pass"),
    match: matches[0] ?? null,
    unanswered: data.unanswered + made.size,
    shownOfferId: picked ?? state.offerId,
    loading: picked !== null,
    decide,
    undo,
    unlike,
    changeOffer,
    startOver,
    closeMatch,
  };
}
