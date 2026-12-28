import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { titled } from "../document.ts";
import { itemClient } from "../screens/item/client.ts";
import { ItemScreen } from "../screens/item/screen.tsx";
import { titleOf } from "../screens/item/words.ts";
import { CannotLoad } from "../ui/cannot-load.tsx";
import { Loading } from "../ui/loading.tsx";
import { orLogIn } from "./-signed-out.ts";

function Item() {
  const loaded = Route.useLoaderData();
  const { item } = Route.useParams();
  const router = useRouter();
  const { screens } = Route.useRouteContext();
  const client = useMemo(
    () => ({
      ...itemClient,
      like: (offerId: string, targetId: string) => {
        const sent = itemClient.like(offerId, targetId);
        const settled = Promise.allSettled([sent]);
        screens.holdSwipeUntil(settled);
        router.clearCache({ filter: ({ routeId }) => routeId === "/items/swipe" });
        void settled.then(() =>
          router.clearCache({ filter: ({ routeId }) => routeId === "/items/proposals" }),
        );
        return sent;
      },
    }),
    [router, screens],
  );
  return <ItemScreen key={item} loaded={loaded} client={client} />;
}

export const Route = createFileRoute("/items/$item")({
  loader: ({ context: { screens }, params: { item }, location }) =>
    orLogIn(screens.item(item), location.href),
  head: ({ loaderData }) => ({
    meta: [{ title: titled(loaderData ? titleOf(loaderData) : "品") }],
  }),
  gcTime: 0,
  component: Item,
  pendingComponent: () => <Loading section="other" />,
  errorComponent: () => <CannotLoad section="other" />,
});
