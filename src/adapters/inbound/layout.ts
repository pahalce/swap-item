import { favicon, themeColor, titled, viewport } from "../../../web/document.ts";
import { fonts, pageStyles } from "../../../web/fonts.ts";
import { staticHeader } from "../../../web/static.tsx";
import type { Section } from "../../../web/static.tsx";
import { mainStyle, safeArea } from "../../../web/ui/frame-style.ts";
import { html, raw } from "hono/html";

type Viewer = { unanswered: number };

export function layout(
  title: string,
  body: unknown,
  viewer: Viewer | null,
  section: Section = "other",
) {
  return html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="${viewport}" />
        <meta name="theme-color" content="${themeColor}" />
        <title>${titled(title)}</title>
        <link rel="${favicon.rel}" href="${favicon.href}" type="${favicon.type}" />
        <link rel="stylesheet" href="${pageStyles}" />
        <link rel="stylesheet" href="${fonts}" />
      </head>
      <body class="${safeArea}">
        ${raw(staticHeader(section, viewer))}
        <main class="${mainStyle}">${body}</main>
      </body>
    </html>`;
}
