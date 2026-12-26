export type Signals = {
  theyWant: "picked" | "conditions" | null;
  youWant: boolean;
};

export type Recommender = <T extends Signals>(candidates: ReadonlyArray<T>) => ReadonlyArray<T>;

type Score = (signals: Signals) => number;

function byScores(...scores: ReadonlyArray<Score>): Recommender {
  return (candidates) =>
    candidates.toSorted((a, b) => {
      for (const score of scores) {
        const difference = score(b) - score(a);
        if (difference) {
          return difference;
        }
      }
      return 0;
    });
}

const theyWant: Score = (signals) =>
  ({ picked: 2, conditions: 1, none: 0 })[signals.theyWant ?? "none"];
const youWant: Score = (signals) => Number(signals.youWant);

export const recommenders = {
  wantedByThem: byScores(theyWant, youWant),
  newest: byScores(),
} satisfies Record<string, Recommender>;
