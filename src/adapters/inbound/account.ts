import { html } from "hono/html";
import { layout } from "./layout.ts";

// Google's sign-in button: its mark, colors and wording follow their branding guidelines.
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
  key: "鍵を確認できませんでした。接続情報をもう一度入力してください。",
} as const;
export type LoginNotice = keyof typeof loginNotices;

// What the person was about to open, so the page says why it asks to sign in.
function purpose(returnTo: string) {
  if (returnTo.startsWith("/items/watch/")) {
    return "交換相手の動画を見る";
  }
  if (returnTo.startsWith("/items/swipe")) {
    return "スワイプで探す";
  }
  if (returnTo.startsWith("/items/proposals")) {
    return "交換の提案を見る";
  }
  if (returnTo.startsWith("/items/mine")) {
    return "自分の商品を見る";
  }
  return returnTo.startsWith("/items") ? "みんなの商品を見る" : "ログイン";
}

export function loginPage(
  returnTo: string,
  {
    google,
    notice,
    app,
  }: { google: boolean; notice?: LoginNotice | undefined; app?: string | undefined },
) {
  // An AI connects to a Google account only, so keys are not offered there.
  const connecting = returnTo.startsWith("/oauth/");
  const title = connecting ? `${app ?? "AI"}とつなぐ` : purpose(returnTo);
  // Keys open the item pages only.
  const keyPath = returnTo.startsWith("/items") ? returnTo : "/items";
  const keyForm = html`<form method="post" action="${keyPath}">
    <label for="key">ChatGPT用の接続URL または Muse用の鍵</label>
    <input type="password" id="key" name="key" required autocomplete="off" />
    <button class="primary">鍵でログイン</button>
  </form>`;
  return layout(
    title,
    html`<section class="panel">
      <h1>${title}</h1>
      ${notice ? html`<p class="notice" role="alert">${loginNotices[notice]}</p>` : ""}
      ${
        google
          ? html`<p>
                ${title === "ログイン" ? "" : "続けるにはログインしてください。"}初めての方も、Googleアカウントだけで始められます。
              </p>
              <a class="google" href="/login/google?${new URLSearchParams({ return: returnTo })}"
                >${googleMark}Googleでログイン</a
              >
              <p class="note">受け取るのはメールアドレスだけで、ほかの利用者には表示しません。</p>
              ${
                connecting
                  ? ""
                  : html`<details ${notice === "key" ? "open" : ""}>
                      <summary>発行済みの鍵でログイン</summary>
                      ${keyForm}
                    </details>`
              }`
          : html`<p>登録時に発行された鍵でログインしてください。</p>
              ${keyForm}`
      }
      <p>初めての方は<a href="/guide">使い方ガイド</a>へ</p>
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
    html`<section class="panel">
      <h1>アカウント</h1>
      ${
        email
          ? html`<p>ログイン中のGoogleアカウント</p>
              <p class="identity">${email}</p>`
          : html`<p>発行済みの鍵でログインしています。</p>`
      }
      ${
        email
          ? html`<h2>つないでいるAI</h2>
              ${
                apps.length
                  ? html`<ul class="apps">
                      ${apps.map(
                        ({ id, name, since }) =>
                          html`<li>
                            <div>
                              <strong>${name}</strong><small>${day.format(since)}から</small>
                            </div>
                            <form method="post" action="/account/disconnect">
                              <input type="hidden" name="connection" value="${id}" />
                              <button class="quiet" aria-label="${name}との接続を解除">解除</button>
                            </form>
                          </li>`,
                      )}
                    </ul>`
                  : html`<p>まだありません。<a href="/guide">使い方ガイド</a>からつなげます。</p>`
              }`
          : ""
      }
      <form method="post" action="/logout"><button class="quiet">ログアウト</button></form>
      <p class="note">ログアウトしても、AIとの接続は続きます。</p>
      <p><a href="/guide">使い方ガイド</a></p>
    </section>`,
    { unanswered },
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
    html`<section class="panel">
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
        <li>商品と希望条件の確認・登録・変更・削除</li>
        <li>撮影リンクの発行と、撮影した動画の確認</li>
        <li>交換相手の検索と、交換候補の登録</li>
        <li>交換の提案の確認と、あなたの返事の送信（承認すると取り消せません）</li>
      </ul>
      <p class="note">
        メールアドレスは${app}に伝えません。接続は「アカウント」からいつでも解除できます。
      </p>
      <form method="post" action="/oauth/authorize" class="answers">
        <input type="hidden" name="handle" value="${handle}" />
        <button class="primary" name="answer" value="allow">許可してつなぐ</button>
        <button class="quiet" name="answer" value="deny">キャンセル</button>
      </form>
    </section>`,
    null,
  );
}

export function consentUnavailablePage() {
  return layout(
    "接続できませんでした",
    html`<section class="panel">
      <h1>接続できませんでした</h1>
      <p>
        接続の途中で時間が経ったか、対応していないAIからの接続です。ChatGPTかMuseに戻って、もう一度つないでください。
      </p>
      <p><a href="/guide">使い方ガイド</a></p>
    </section>`,
    null,
  );
}
