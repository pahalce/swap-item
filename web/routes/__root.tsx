import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ScreenData } from "../router.tsx";
import { favicon, themeColor, viewport } from "../document.ts";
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
      { name: "viewport", content: viewport },
      { name: "theme-color", content: themeColor },
    ],
    links: [favicon],
  }),
  component: Document,
});
