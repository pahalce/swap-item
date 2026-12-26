import type { MatchesData, Offer } from "../../contract.ts";

export type State = "unanswered" | "waiting" | "accepted" | "closed";
export type Decision = NonNullable<Offer["decision"]>;

export function stateOf({ status, decision }: Offer): State {
  if (status === "pending") {
    return decision === null ? "unanswered" : "waiting";
  }
  return status === "accepted" ? "accepted" : "closed";
}

export const othersDecided = ({ approvals, decision, size }: Offer) =>
  approvals - Number(decision === "approve") === size - 1;

type Offers = ReadonlyArray<Offer>;

export const inState = (offers: Offers, state: State) =>
  offers
    .filter((offer) => stateOf(offer) === state)
    .toSorted((a, b) => Number(othersDecided(b)) - Number(othersDecided(a)));

export const countUnanswered = (offers: Offers) => inState(offers, "unanswered").length;

const sharesItem = (a: Offer, b: Offer) =>
  a.id !== b.id && (a.give.id === b.give.id || a.receive.id === b.receive.id);

export const settledBy = (offer: Offer, offers: Offers) =>
  offers.find((other) => other.status === "accepted" && sharesItem(offer, other)) ?? null;

export const rivalsOf = (offer: Offer, offers: Offers) =>
  offers.filter((other) => other.status === "pending" && sharesItem(offer, other)).length;

export const anyCompeting = (offers: Offers) =>
  offers.some((offer) => offer.status === "pending" && rivalsOf(offer, offers) > 0);

function progressOf({ status, decision, approvals }: Offer) {
  const settled = status === "pending" ? 0 : 1000;
  return settled + approvals * 2 + Number(decision !== null);
}

export function withoutGoingBack(known: MatchesData | null, next: MatchesData): MatchesData {
  const before = new Map(known?.offers.map((offer) => [offer.id, offer]));
  return {
    ...next,
    offers: next.offers.map((offer) => {
      const seen = before.get(offer.id);
      return seen && progressOf(seen) > progressOf(offer) ? seen : offer;
    }),
  };
}
