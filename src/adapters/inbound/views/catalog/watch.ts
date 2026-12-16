import { html } from "hono/html";
import { layout } from "./layout.ts";
import { videoPath } from "../../../../edge/video.ts";

export function watchPage(id: string) {
  return layout(
    "交換相手の動画",
    html`<section class="panel media">
      <h1>交換相手の動画</h1>
      <video src="${videoPath(id)}" controls playsinline preload="metadata"></video>
    </section>`,
  );
}
