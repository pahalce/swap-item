import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ScreenData } from "../router.tsx";
import { fonts } from "../fonts.ts";
import { RouterNavigation } from "../router-navigation.tsx";
import "../styles.ts";

function Document() {
  return (
    <html lang="ja">
      <head>
        <HeadContent />
      </head>
      <body>
        <RouterNavigation>
          <Outlet />
        </RouterNavigation>
        <link rel="stylesheet" href={fonts} />
        <Scripts />
      </body>
    </html>
  );
}

export const Route = createRootRouteWithContext<{ screens: ScreenData }>()({
  head: () => ({
    meta: [
      { title: "swap-item" },
      { charSet: "utf8" },
      {
        name: "viewport",
        content:
          "width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content",
      },
      { name: "theme-color", content: "#eceef2" },
    ],
    links: [{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }],
  }),
  component: Document,
});
