import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn, getGlobalStartContext } from "@tanstack/react-start";
import type { ScreenSource } from "./contract.ts";
import { routeTree } from "./routeTree.gen.ts";
import { loadItem } from "./screens/item/client.ts";
import { matchesClient } from "./screens/matches/client.ts";
import { createMatchesStore } from "./screens/matches/store.ts";
import { loadSwipe } from "./screens/swipe/client.ts";

const watchSwipeBack = createIsomorphicFn()
  .client(() => {
    let moved = false;
    const remember = ({ hasUAVisualTransition }: PopStateEvent) => {
      moved = hasUAVisualTransition;
    };
    addEventListener("popstate", remember, { capture: true });
    return () => {
      const already = moved;
      moved = false;
      return already;
    };
  })
  .server(() => () => false);

const forThisRequest = createIsomorphicFn()
  .client((): { source: ScreenSource; nonce?: string } => {
    const { load } = matchesClient;
    return { source: { matches: load, swipe: loadSwipe, item: loadItem } };
  })
  .server(() => getGlobalStartContext());

function screenData({ matches, swipe, item }: ScreenSource) {
  let choicesSent: Promise<unknown> = Promise.resolve();
  return {
    swipe: async (item: string | undefined) => {
      await choicesSent;
      return swipe(item);
    },
    item,
    holdSwipeUntil(sent: Promise<unknown>) {
      choicesSent = sent;
    },
    matches: createMatchesStore({ load: matches, answer: matchesClient.answer }),
  };
}
const feelsInstantMs = 150;
const longEnoughToReadMs = 300;

export type ScreenData = ReturnType<typeof screenData>;

export function getRouter() {
  const request = forThisRequest();
  if (!request) {
    throw new Error("Screens are served only through the Worker, which passes their data.");
  }
  const movedByBrowser = watchSwipeBack();
  return createRouter({
    routeTree,
    context: { screens: screenData(request.source) },
    ssr: { nonce: request.nonce },
    defaultPreloadDelay: 0,
    defaultPendingMs: feelsInstantMs,
    defaultPendingMinMs: longEnoughToReadMs,
    defaultViewTransition: {
      types: ({ pathChanged }) => {
        const alreadyMoved = movedByBrowser();
        return pathChanged && !alreadyMoved ? [] : false;
      },
    },
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
    server: { requestContext: { source: ScreenSource; nonce: string } };
  }
}
