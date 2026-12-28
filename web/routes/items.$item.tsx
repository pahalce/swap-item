import { createFileRoute, useRouter } from "@tanstack/react-router";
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
  return (
    <ItemScreen
      key={item}
      loaded={loaded}
      client={itemClient}
      onLiked={() => router.clearCache()}
    />
  );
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
