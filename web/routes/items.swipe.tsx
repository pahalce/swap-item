import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { fallback, object, optional, string } from "valibot";
import { titled } from "../document.ts";
import { swipeClient } from "../screens/swipe/client.ts";
import { SwipeScreen } from "../screens/swipe/screen.tsx";
import { CannotLoad } from "../ui/cannot-load.tsx";
import { Loading } from "../ui/loading.tsx";
import { orLogIn } from "./-signed-out.ts";

function replaceUrlWithoutNavigating(url: string) {
  History.prototype.replaceState.call(history, history.state, "", url);
}

function Swipe() {
  const data = Route.useLoaderData();
  const router = useRouter();
  const { screens } = Route.useRouteContext();
  const outside = useMemo(
    () => ({
      onOfferChange: (item: string) =>
        replaceUrlWithoutNavigating("?" + new URLSearchParams({ item }).toString()),
      onMatchesChanged: () => {
        router.clearCache({ filter: ({ routeId }) => routeId === "/items/proposals" });
        void router.preloadRoute({ to: "/items/proposals" });
      },
      onLeave: (item: string | null, sent: Promise<unknown>) => {
        screens.holdSwipeUntil(sent);
        router.clearCache({ filter: ({ routeId }) => routeId === "/items/swipe" });
        void router.preloadRoute({ to: "/items/swipe", search: item ? { item } : {} });
      },
    }),
    [router, screens],
  );
  return <SwipeScreen data={data} client={swipeClient} outside={outside} />;
}

const deckStaysFreshMs = 30_000;
const untilNextVisitMs = 5 * 60_000;

export const Route = createFileRoute("/items/swipe")({
  validateSearch: object({ item: fallback(optional(string()), undefined) }),
  loaderDeps: ({ search: { item } }) => ({ item }),
  head: () => ({ meta: [{ title: titled("スワイプで探す") }] }),
  loader: {
    handler: ({ context, deps, location }) =>
      orLogIn(context.screens.swipe(deps.item), location.href),
    staleReloadMode: "blocking",
  },
  staleTime: Infinity,
  gcTime: 0,
  preloadStaleTime: deckStaysFreshMs,
  preloadGcTime: untilNextVisitMs,
  component: Swipe,
  pendingComponent: () => <Loading section="swipe" />,
  errorComponent: () => <CannotLoad section="swipe" />,
});
