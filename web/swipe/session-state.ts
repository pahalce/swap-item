import type { DealtCard, Deck, LikedCard } from "./client.ts";
import type { Decision } from "./motion.ts";

type Entry = { key: string; card: DealtCard; decision: Decision | null; choice: number };
export type State = {
  offerId: string | null;
  entries: ReadonlyArray<Entry>;
  index: number;
  hasMore: boolean;
  hasPassed: boolean;
  likes: ReadonlyArray<LikedCard>;
};
type Action =
  | { type: "dealt"; offerId: string; deck: Deck }
  | { type: "refilled"; offerId: string; deck: Deck }
  | { type: "decided"; key: string; decision: Decision; choice: number }
  | { type: "undone"; key: string; choice: number }
  | { type: "returned"; card: DealtCard; choice: number }
  | { type: "unliked"; id: string }
  | { type: "reliked"; card: LikedCard }
  | { type: "matched"; id: string; proposalId: string };

const visibleCards = 3;

export const fresh = (cards: ReadonlyArray<DealtCard>): Array<Entry> =>
  cards.map((card) => ({ key: card.id, card, decision: null, choice: 0 }));

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "dealt":
      return {
        offerId: action.offerId,
        entries: fresh(action.deck.cards),
        index: 0,
        hasMore: action.deck.hasMore,
        hasPassed: action.deck.hasPassed,
        likes: action.deck.likes,
      };
    case "refilled": {
      if (action.offerId !== state.offerId) {
        return state;
      }
      const known = new Set(state.entries.map(({ card }) => card.id));
      const added = action.deck.cards.filter(({ id }) => !known.has(id));
      return {
        ...state,
        entries: [...state.entries, ...fresh(added)],
        hasMore: action.deck.hasMore,
        hasPassed: action.deck.hasPassed,
      };
    }
    case "decided": {
      const entry = state.entries[state.index];
      if (entry?.key !== action.key) {
        return state;
      }
      const others = state.likes.filter(({ id }) => id !== entry.card.id);
      return {
        ...state,
        entries: state.entries.with(state.index, {
          ...entry,
          decision: action.decision,
          choice: action.choice,
        }),
        index: state.index + 1,
        likes:
          action.decision === "like"
            ? [{ ...entry.card, proposalId: null, ended: false }, ...others]
            : others,
      };
    }
    case "undone": {
      const entry = state.entries[state.index - 1];
      if (entry?.key !== action.key) {
        return state;
      }
      return {
        ...state,
        entries: state.entries
          .with(state.index - 1, { ...entry, decision: null, choice: action.choice })
          .filter(({ card }, at) => at < state.index || card.id !== entry.card.id),
        index: state.index - 1,
        likes: state.likes.filter(({ id }) => id !== entry.card.id),
      };
    }
    case "returned": {
      const at = Math.min(state.entries.length, state.index + visibleCards);
      return {
        ...state,
        entries: state.entries.toSpliced(at, 0, {
          key: `${action.card.id}:${action.choice}`,
          card: action.card,
          decision: null,
          choice: 0,
        }),
        likes: state.likes.filter(({ id }) => id !== action.card.id),
      };
    }
    case "unliked":
      return { ...state, likes: state.likes.filter(({ id }) => id !== action.id) };
    case "matched":
      return {
        ...state,
        likes: state.likes.map((card) =>
          card.id === action.id ? { ...card, proposalId: action.proposalId } : card,
        ),
      };
    case "reliked":
      return state.likes.some(({ id }) => id === action.card.id)
        ? state
        : { ...state, likes: [action.card, ...state.likes] };
  }
}

export const stands = (state: State, key: string, choice: number) =>
  state.entries.some((entry) => entry.key === key && entry.choice === choice);

export const lastChoiceOf = (state: State, id: string) =>
  Math.max(0, ...state.entries.filter(({ card }) => card.id === id).map(({ choice }) => choice));

export const returnsToLikes = (
  state: State,
  { id, decision, choice }: { id: string; decision: Decision; choice: number },
) => decision === "like" && lastChoiceOf(state, id) === choice;
