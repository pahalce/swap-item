import { html, raw } from "hono/html";
import { handover } from "../../../web/handover.ts";
import { buttonStyle } from "../../../web/ui/button.ts";
import { titleTop } from "../../../web/ui/frame-style.ts";
import { layout } from "./layout.ts";

function step(number: number, title: string, body: unknown) {
  return html`<section class="step">
    <h2><span class="number" aria-hidden="true">${number}</span>${title}</h2>
    ${body}
  </section>`;
}

const example = (words: string) => html`<blockquote>${words}</blockquote>`;

const museRequest = (origin: string) => `カスタムコネクターを作って。
名前: swap-item
種類: リモートMCPサーバー（Streamable HTTP）
URL: ${origin}/mcp
認証: OAuth（クライアントは動的登録。クライアントIDやシークレットの入力は不要）
接続用のログイン画面を開いて。`;

function connection(origin: string) {
  return html`<p>
      ChatGPTには、このURLを登録します。Museは、下の手順の文面をチャットに送るだけです。どちらも鍵やパスワードは要りません。
    </p>
    <div class="copy">
      <input
        id="mcp-url"
        aria-label="MCPサーバーのURL"
        value="${origin}/mcp"
        readonly
        spellcheck="false"
      />
      <button
        type="button"
        class="${buttonStyle("ink")}"
        data-copy="mcp-url"
        aria-label="MCPサーバーのURLをコピー"
      >
        コピー
      </button>
    </div>
    <p class="note copied" id="mcp-url-copied" role="status"></p>
    <details name="ai">
      <summary>ChatGPTの手順</summary>
      <ol>
        <li>
          Web版のChatGPTで「Plugins」を開き、＋ボタンから「Add custom MCP server」を選びます。
        </li>
        <li>名前に「swap-item」、「Connection」に上のURLを入力します。</li>
        <li>認証に「OAuth」を選びます。IDやシークレットの欄は空のままで構いません。</li>
        <li>注意事項を確認して「Create as a plugin」を選びます。</li>
        <li>swap-itemの画面が開いたら、Googleでログインして「許可してつなぐ」を押します。</li>
        <li>
          新しいチャットで「@」を入力し、swap-itemを選んでから話しかけます。選択はメッセージごとに必要です。
        </li>
      </ol>
      <p class="note">
        ChatGPT Business・Enterprise・EduのWeb版で使えます。ワークスペースで「Create plugins with
        MCPs」の権限が必要です。
      </p>
    </details>
    <details name="ai">
      <summary>Museの手順</summary>
      <ol>
        <li>
          次の文面をコピーして、Museのチャットに送ります。
          <div class="copy">
            <textarea
              id="muse-request"
              aria-label="Museに送る文面"
              rows="6"
              readonly
              spellcheck="false"
            >
${museRequest(origin)}</textarea>
            <button
              type="button"
              class="${buttonStyle("ink")}"
              data-copy="muse-request"
              aria-label="Museに送る文面をコピー"
            >
              コピー
            </button>
          </div>
          <p class="note copied" id="muse-request-copied" role="status"></p>
        </li>
        <li>swap-itemの画面が開いたら、Googleでログインして「許可してつなぐ」を押します。</li>
        <li>
          ツールの許可を選べる場合は、マッチへの返事（<code>respond_to_proposal</code>）を「常に許可」にせず、毎回確認する設定にします。
        </li>
      </ol>
    </details>
    <p class="note">
      AIの画面の表示は変わることがあります。両方つないでも、同じGoogleアカウントなら同じ品とマッチを扱えます。接続は「<a
        href="/account"
        >アカウント</a
      >」からいつでも解除できます。
    </p>`;
}

export function guidePage(origin: string, nonce: string, viewer: { unanswered: number } | null) {
  return layout(
    "使い方",
    html`<div class="heading narrow ${titleTop}">
        <div>
          <h1>持っている物を、欲しい物に。</h1>
          <p>
            手持ちの品を出品して、気になる品を「ほしい」に入れましょう。お互いに「ほしい」と思うとマッチします。${handover}
          </p>
        </div>
      </div>
      <div class="narrow guide-steps">
        ${step(
          1,
          viewer ? "ログイン済みです" : "Googleでログインする",
          viewer
            ? html`<p>
                <a href="/items">みんなの品</a>や<a href="/items/swipe">スワイプ</a
                >で、交換できる品を見られます。
              </p>`
            : html`<p>初めての方も、Googleアカウントだけで始められます。</p>
                <a class="mt-12 ${buttonStyle("ink")}" href="/login">ログインして始める</a>`,
        )}
        ${step(2, "ChatGPTかMuseをつなぐ", connection(origin))}
        ${step(
          3,
          "話しかけて出品する",
          html`${example("黒いカメラを交換に出したい。洗濯機がほしいけど、ほかにも良いものがあれば教えて")}
            <ol>
              <li>
                届いたリンクを開き、品物を10〜20秒ほど撮影します。全体、メーカーや型番、傷や汚れ、動く様子を順に映してください。
              </li>
              <li>チャットに戻って「撮影したよ」と伝えます。</li>
              <li>AIが作った品名や説明、希望メモ、公開範囲を確かめ、同意すると登録されます。</li>
            </ol>
            <p class="note">
              動画は音声も含めてほかの利用者が見ます。顔・住所・製造番号や私的な会話が入らないようにしてください。
            </p>`,
        )}
        ${step(
          4,
          "マッチしたら、交換するか決める",
          html`<p>
            スワイプやAIとの会話で「ほしい」に入れておくと、相手もあなたの品を「ほしい」に入れた時にマッチします。「ほしい」だけでは交換は決まりません。届いた「<a
              href="/items/proposals"
              >マッチ</a
            >」で品物の状態を動画で確かめ、本当に交換するかを決めてください。2人とも「交換する」と決めると成立します。返事は取り消せません。
          </p>`,
        )}
        <section class="step">
          <h2>ほかの話しかけ方</h2>
          ${example("毎朝9時に、マッチの状況と、希望メモに合いそうな新しい品を教えて")}
          ${example("希望メモに合いそうな品を見せて")}
          ${example("キャンプでお湯を沸かせるものを探して")}
          ${example("さっき登録した本を削除して")}
          <p class="note">
            定期報告は、AIの定期タスクからこの接続を使える場合に届きます。予約できたかをチャットで確かめてください。
          </p>
        </section>
        <section class="step">
          <h2>困ったときは</h2>
          <dl class="faq">
            <div>
              <dt>交換相手が見つからない</dt>
              <dd>
                品が公開中か、「<a href="/items/mine">自分の品</a
                >」で確かめてください。公開中なら、ほしい品を「ほしい」に入れておくと、その持ち主のスワイプであなたの品が先に出ます。
              </dd>
            </div>
            <div>
              <dt>だれに見えるか知りたい</dt>
              <dd>
                公開した品は、動画・品名・説明・タグがログインした人に見えます。非公開の品と希望メモは、あなただけに見えます。メールアドレスはだれにも見えません。
              </dd>
            </div>
            <div>
              <dt>端末をなくした・使わないAIがある</dt>
              <dd>
                「<a href="/account">アカウント</a
                >」でAIの接続を解除してください。解除したAIは、すぐに操作できなくなります。
              </dd>
            </div>
          </dl>
        </section>
      </div>
      <script nonce="${nonce}">
        ${raw(copyScript)};
      </script>`,
    viewer,
  );
}

const copyScript = `
for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const field = document.getElementById(button.dataset.copy);
    const status = document.getElementById(field.id + "-copied");
    status.textContent = "";
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = "コピーしました。";
    } catch {
      field.select();
      status.textContent = "コピーできませんでした。選択された文字を、端末の操作でコピーしてください。";
    }
  });
}
`;
