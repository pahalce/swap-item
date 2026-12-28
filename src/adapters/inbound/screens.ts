import type {
  MatchesData,
  Offer as OfferView,
  ScreenSource,
  SwipeData,
} from "../../../web/contract.ts";
import type { deckInput } from "../../modules/discovery/domain.ts";
import type { Offer } from "../../modules/exchange/domain.ts";
import { canOffer } from "../../modules/item/domain.ts";
import type { Item } from "../../modules/item/domain.ts";
import type { Progress } from "../../modules/matching/domain.ts";
import type { Result } from "../../modules/shared/domain.ts";
import type { InferOutput } from "valibot";

type Pages = {
  progress: () => Promise<Progress>;
  mine: () => Promise<ReadonlyArray<Item>>;
  proposals: {
    listProposals: () => Promise<ReadonlyArray<Offer>>;
    unanswered: () => Promise<number>;
  };
  deck: (
    input: InferOutput<typeof deckInput>,
  ) => Promise<Result<NonNullable<SwipeData["deck"]>, unknown>>;
};

const withoutMediaOnceClosed = (offer: Offer): OfferView =>
  offer.status === "pending" || offer.status === "accepted"
    ? offer
    : { ...offer, receive: { ...offer.receive, photo: null, video: null } };

function stockIn(steps: Progress["steps"]): MatchesData["stock"] {
  if (steps.some(({ stage }) => stage === "unregistered")) {
    return "none";
  }
  return steps.every(({ stage }) => stage === "unpublished") ? "unpublished" : "ready";
}

export function screenSource(pages: Pages): ScreenSource {
  return {
    async matches() {
      const [offers, { steps }] = await Promise.all([
        pages.proposals.listProposals(),
        pages.progress(),
      ]);
      return {
        offers: offers.map(withoutMediaOnceClosed),
        stock: stockIn(steps),
      };
    },
    async swipe(selected) {
      const [items, unanswered] = await Promise.all([pages.mine(), pages.proposals.unanswered()]);
      const offers = items.flatMap((item) => {
        const { id, title, description, photo, video } = item;
        return canOffer(item) ? [{ id, title, description, photo, video }] : [];
      });
      const offer = offers.find(({ id }) => id === selected) ?? offers[0] ?? null;
      const deck = offer && (await pages.deck({ itemId: offer.id }));
      return {
        offers,
        unpublished: items.filter(({ status }) => status === "private").length,
        unanswered,
        offerId: offer?.id ?? null,
        deck: deck?.ok ? deck.value : null,
      };
    },
  };
}
