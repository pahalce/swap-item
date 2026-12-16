import { html, raw } from "hono/html";
import { layout } from "./layout.ts";
import { cameraScript } from "./camera-script.ts";

export function capturePage(nonce: string) {
  return layout(
    "商品の撮影",
    html`<section class="panel media">
        <div id="camera">
          <h1 id="heading">商品を撮影</h1>
          <p id="hint">全体・型番・傷・動く様子をゆっくり映してください。</p>
          <video playsinline muted autoplay hidden></video>
          <p id="message" role="status">カメラを許可してください。</p>
          <button class="primary" id="record" hidden>撮影を開始</button>
          <input id="file" type="file" accept="video/*" capture="environment" hidden />
          <button class="primary" id="native" hidden>端末のカメラで撮る</button>
          <button class="primary" id="send" hidden>送る</button>
          <button id="retry" hidden>撮り直す</button>
        </div>
        <div id="done" hidden>
          <h1>撮影できました</h1>
          <p>チャットに戻って<strong>「撮影したよ」</strong>と送ってください。</p>
          <button id="back" class="primary">チャットに戻る</button>
        </div>
      </section>
      <script nonce="${nonce}">
        ${raw(cameraScript)};
      </script>`,
    false,
  );
}
