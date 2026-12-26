import { staticProblem } from "../../../web/static.tsx";
import { buttonStyle } from "../../../web/ui/button.ts";
import { panelStyle } from "../../../web/ui/frame-style.ts";
import { html, raw } from "hono/html";
import { layout } from "./layout.ts";

const googleMark = html`<svg viewBox="0 0 48 48" aria-hidden="true">
  <path
    fill="#EA4335"
    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
  />
  <path
    fill="#4285F4"
    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
  />
  <path
    fill="#FBBC05"
    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
  />
  <path
    fill="#34A853"
    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
  />
</svg>`;

const loginNotices = {
  cancelled: "Googleでのログインを中止しました。続ける場合は、もう一度お試しください。",
  expired: "ログインの途中で時間が経ったか、別の画面で開かれました。もう一度お試しください。",
  failed: "Googleでログインできませんでした。時間をおいて、もう一度お試しください。",
} as const;
export type LoginNotice = keyof typeof loginNotices;

function purpose(returnTo: string) {
  if (returnTo.startsWith("/items/watch/")) {
    return "交換相手の動画を見る";
  }
  if (returnTo.startsWith("/items/swipe")) {
    return "スワイプで探す";
  }
  if (returnTo.startsWith("/items/proposals")) {
    return "マッチを見る";
  }
  if (returnTo.startsWith("/items/mine")) {
    return "自分の品を見る";
  }
  return returnTo.startsWith("/items") ? "みんなの品を見る" : "ログイン";
}

export function loginPage(
  returnTo: string,
  { notice, app }: { notice?: LoginNotice | undefined; app?: string | undefined } = {},
) {
  const title = returnTo.startsWith("/oauth/") ? `${app ?? "AI"}とつなぐ` : purpose(returnTo);
  return layout(
    title,
    html`<section class="panel ${panelStyle}">
      <h1>${title}</h1>
      ${notice ? raw(staticProblem(loginNotices[notice])) : ""}
      <p>
        ${title === "ログイン" ? "" : "続けるにはログインしてください。"}初めての方も、Googleアカウントだけで始められます。
      </p>
      <a class="google" href="/login/google?${new URLSearchParams({ return: returnTo })}"
        >${googleMark}Googleでログイン</a
      >
      <p class="note">受け取るのはメールアドレスだけで、ほかの利用者には表示しません。</p>
      <p><a href="/guide">swap-itemの使い方</a></p>
    </section>`,
    null,
  );
}

type ConnectedApp = { id: string; name: string; since: Date };

export function accountPage(
  email: string | null,
  apps: ReadonlyArray<ConnectedApp>,
  unanswered: number,
) {
  const day = new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeZone: "Asia/Tokyo" });
  return layout(
    "アカウント",
    html`<section class="panel ${panelStyle}">
      <h1>アカウント</h1>
      <p>ログイン中のGoogleアカウント</p>
      ${email ? html`<p class="identity">${email}</p>` : ""}
      <h2>つないでいるAI</h2>
      ${
        apps.length
          ? html`<ul class="apps">
              ${apps.map(
                ({ id, name, since }) =>
                  html`<li>
                    <div><strong>${name}</strong><small>${day.format(since)}から</small></div>
                    <form method="post" action="/account/disconnect">
                      <input type="hidden" name="connection" value="${id}" />
                      <button
                        class="${buttonStyle("quiet", "small")}"
                        aria-label="${name}との接続を解除"
                      >
                        解除
                      </button>
                    </form>
                  </li>`,
              )}
            </ul>`
          : html`<p>まだありません。<a href="/guide">使い方</a>を見てつなげます。</p>`
      }
      <form method="post" action="/logout">
        <button class="${buttonStyle("quiet")}">ログアウト</button>
      </form>
      <p class="note">ログアウトしても、AIとの接続は続きます。</p>
      <p><a href="/guide">使い方</a></p>
    </section>`,
    { unanswered },
    "account",
  );
}

export function consentPage({
  app,
  email,
  handle,
  returnTo,
}: {
  app: string;
  email: string | null;
  handle: string;
  returnTo: string;
}) {
  return layout(
    `${app}とつなぐ`,
    html`<section class="panel ${panelStyle}">
      <h1>${app}とつなぐ</h1>
      <p>${app}が、次のアカウントのあなたとしてswap-itemを使えるようになります。</p>
      <div class="chosen">
        <strong>${email ?? "Googleアカウント"}</strong>
        <a href="/login/google?${new URLSearchParams({ return: returnTo }).toString()}"
          >別のアカウントを使う</a
        >
      </div>
      <h2>${app}ができること</h2>
      <ul class="grants">
        <li>品の確認・登録・公開・削除</li>
        <li>撮影リンクの発行と、撮影した動画の確認</li>
        <li>交換相手の検索と、「ほしい」の登録</li>
        <li>マッチの確認と、交換するかどうかの返事（取り消せません）</li>
      </ul>
      <p class="note">
        メールアドレスは${app}に伝えません。接続は「アカウント」からいつでも解除できます。
      </p>
      <form method="post" action="/oauth/authorize" class="answers">
        <input type="hidden" name="handle" value="${handle}" />
        <button class="${buttonStyle("ink")}" name="answer" value="allow">許可してつなぐ</button>
        <button class="${buttonStyle("quiet")}" name="answer" value="deny">キャンセル</button>
      </form>
    </section>`,
    null,
  );
}

export function consentUnavailablePage() {
  return layout(
    "接続できませんでした",
    html`<section class="panel ${panelStyle}">
      <h1>接続できませんでした</h1>
      <p>
        接続の途中で時間が経ったか、対応していないAIからの接続です。ChatGPTかMuseに戻って、もう一度つないでください。
      </p>
      <p><a href="/guide">使い方</a></p>
    </section>`,
    null,
  );
}
