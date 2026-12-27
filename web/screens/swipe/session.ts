import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type { DealtCard, Item, LikedCard, SwipeData } from "../../contract.ts";
import { failureOf } from "../../request-error.ts";
import { announce } from "../../ui/announce.ts";
import { brief, nameOf } from "../../ui/item.ts";
import type { Decision } from "../../ui/motion.ts";
import { useNavigation } from "../../ui/navigation.tsx";
import { toaster } from "../../ui/toast.tsx";
import type { SwipeClient } from "./client.ts";
import { openDeck, reduce, stands } from "./session-state.ts";

export type Match = { card: DealtCard; offerId: string; proposalId: string };

const refillBelow = 6;
const throwVisibleMs = 320;
const retryMs = 4000;
const shortName = (item: Item) => brief(nameOf(item), 20);

const nothingLeftToUndo = (error: unknown) => failureOf(error) === "unavailable";

type Going = Pick<ReturnType<typeof useNavigation>, "go" | "restart" | "reload">;

function createNotices({ go, restart, reload }: Going) {
  function explain(error: unknown, card: Item | null) {
    const failure = failureOf(error);
    if (failure === "signed_out") {
      toaster.error("ログインの有効期限が切れました", {
        id: "signed-out",
        duration: Infinity,
        action: { label: "ログイン", onAction: () => reload() },
      });
    } else if (failure === "no_offer") {
      toaster.error("この渡す品は、もう交換に出せません", {
        id: "no-offer",
        duration: Infinity,
        action: { label: "選び直す", onAction: () => restart("/items/swipe") },
      });
    } else if (failure === "unavailable") {
      toaster(
        card ? `「${shortName(card)}」は交換済みか、公開が終わっています` : "読み込めませんでした",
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

  function remains(card: Item, proposalId: string) {
    toaster(`「${shortName(card)}」とのマッチは残っています`, {
      id: `remains-${proposalId}`,
      action: {
        label: "見る",
        onAction: () => go(`/items/proposals/${proposalId}`),
      },
    });
  }

  return { explain, remains };
}

const onlyForThisScreen = ["signed-out", "no-offer", "offline"];

type Outside = {
  onOfferChange: (offerId: string) => void;
  onMatchesChanged: () => void;
  onLeave: (offerId: string | null, sent: Promise<unknown>) => void;
};

export function useSwipeSession(data: SwipeData, client: SwipeClient, outside: Outside) {
  const { go, restart, reload } = useNavigation();
  const { explain, remains } = useMemo(
    () => createNotices({ go, restart, reload }),
    [go, restart, reload],
  );
  const { onOfferChange, onMatchesChanged, onLeave } = outside;
  const [state, dispatch] = useReducer(reduce, openDeck(data.offerId, data.deck));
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
          if (match) {
            onMatchesChanged();
          }
          dispatch({
            type: "settled",
            id: card.id,
            choice,
            delivered:
              decision === "like" || match
                ? { ...card, match: match && { ...match, answered: false }, ended: false }
                : "none",
          });
          if (decision === "pass") {
            if (match) {
              remains(card, match.proposalId);
            }
            return;
          }
          await flown;
          const listed = latest.current.likes.some(({ id }) => id === card.id);
          if (match && listed && stands(latest.current, key, choice)) {
            setMatches((all) => [...all, { card, offerId, proposalId: match.proposalId }]);
            setMade((all) => new Set(all).add(card.id));
          }
        },
        (error: unknown) => {
          const standing = stands(latest.current, key, choice);
          const failure = standing ? explain(error, card) : failureOf(error);
          dispatch({
            type: "settled",
            id: card.id,
            choice,
            delivered: failure === "unavailable" ? "none" : "unchanged",
          });
          if (standing && failure !== "unavailable") {
            dispatch({ type: "returned", card, choice });
          }
        },
      );
    },
    [client, explain, inOrderPerCard, onMatchesChanged, remains],
  );

  const notUndone = useCallback(
    (error: unknown, id: string, choice: number) => {
      const nothingLeft = nothingLeftToUndo(error);
      if (!nothingLeft) {
        explain(error, null);
      }
      dispatch({ type: "settled", id, choice, delivered: nothingLeft ? "none" : "unchanged" });
    },
    [explain],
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
      if (decision === "like") {
        setMade((all) => new Set([...all].filter((id) => id !== card.id)));
      }
      announce(`${nameOf(card)}に戻しました`);
      inOrderPerCard(card.id, () =>
        client.undo({ itemId: offerId, targetId: card.id, decision }),
      ).then(
        (match) => {
          onMatchesChanged();
          const delivered = decision === "like" ? "none" : "unchanged";
          dispatch({
            type: "settled",
            id: card.id,
            choice,
            delivered: match
              ? { ...card, match: { ...match, answered: false }, ended: false }
              : delivered,
          });
          if (match) {
            remains(card, match.proposalId);
            setMade((all) => new Set(all).add(card.id));
          }
        },
        (error: unknown) => notUndone(error, card.id, choice),
      );
    },
    [client, inOrderPerCard, notUndone, onMatchesChanged, remains],
  );

  const unlike = useCallback(
    (card: LikedCard) => {
      const { offerId } = latest.current;
      if (!offerId) {
        return;
      }
      const choice = ++choices.current;
      dispatch({ type: "unliked", id: card.id, choice });
      inOrderPerCard(card.id, () =>
        client.undo({ itemId: offerId, targetId: card.id, decision: "like" }),
      ).then(
        (match) => {
          onMatchesChanged();
          dispatch({
            type: "settled",
            id: card.id,
            choice,
            delivered: match ? { ...card, match: { ...match, answered: false } } : "none",
          });
          if (match) {
            remains(card, match.proposalId);
            setMade((all) => new Set(all).add(card.id));
          }
        },
        (error: unknown) => notUndone(error, card.id, choice),
      );
    },
    [client, inOrderPerCard, notUndone, onMatchesChanged, remains],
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
          onOfferChange(offerId);
        }
      } catch (error) {
        if (ticket === asked.current) {
          explain(error, null);
        }
      } finally {
        if (ticket === asked.current) {
          setPicked(null);
        }
      }
    },
    [client, explain, onOfferChange],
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
  }, [client, explain, offerId, runningLow, dealtCount]);

  useEffect(() => {
    const sending = queue.current;
    const deals = asked;
    return () => {
      deals.current++;
      onlyForThisScreen.forEach((id) => toaster.dismiss(id));
      onLeave(latest.current.offerId, Promise.allSettled(sending.values()));
    };
  }, [onLeave]);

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
