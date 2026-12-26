import {
  createFileRoute,
  isRedirect,
  useMatch,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { titled } from "../document.ts";
import { MatchesScreen } from "../screens/matches/screen.tsx";
import { CannotLoad } from "../ui/cannot-load.tsx";
import { Loading } from "../ui/loading.tsx";
import { orLogIn } from "./-signed-out.ts";

function Matches() {
  const loaded = Route.useLoaderData();
  const { screens } = Route.useRouteContext();
  const router = useRouter();
  const refreshing = useMatch({ from: Route.id, select: ({ isFetching }) => isFetching !== false });
  const opened = useParams({ strict: false, select: ({ proposal }) => proposal ?? null });

  useEffect(() => screens.matches.adopt(loaded), [screens, loaded]);
  useEffect(() => {
    const refreshAfterBack = ({ persisted }: PageTransitionEvent) => {
      if (persisted) {
        void router.invalidate();
      }
    };
    addEventListener("pageshow", refreshAfterBack);
    return () => removeEventListener("pageshow", refreshAfterBack);
  }, [router]);

  const forgetOldDeck = useCallback(
    () => router.clearCache({ filter: ({ routeId }) => routeId === "/items/swipe" }),
    [router],
  );
  return (
    <MatchesScreen
      loaded={loaded}
      store={screens.matches}
      opened={opened}
      waitingForNew={refreshing}
      onAnswered={forgetOldDeck}
    />
  );
}

export const Route = createFileRoute("/items/proposals")({
  head: () => ({ meta: [{ title: titled("マッチ") }] }),
  loader: async ({ context: { screens }, location }) => {
    try {
      return await orLogIn(screens.matches.load(), location.href);
    } catch (error) {
      const shown = screens.matches.latest();
      if (isRedirect(error) || !shown) {
        throw error;
      }
      return shown;
    }
  },
  component: Matches,
  pendingComponent: () => <Loading section="matches" />,
  errorComponent: () => <CannotLoad section="matches" />,
});
