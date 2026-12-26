import { html, raw } from "hono/html";
import { layout } from "./layout.ts";

function step(number: number, title: string, body: unknown) {
  return html`<section class="step">
    <h2><span class="number" aria-hidden="true">${number}</span>${title}</h2>
    ${body}
  </section>`;
}

const example = (words: string) => html`<blockquote>${words}</blockquote>`;

// Muse has no reliable place in its settings to enter a server, but sets one up when asked.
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
      <button type="button" class="primary" data-copy="mcp-url">コピー</button>
    </div>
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
          <div class="copy message">
            <textarea
              id="muse-request"
              aria-label="Museに送る文面"
              rows="6"
              readonly
              spellcheck="false"
            >
${museRequest(origin)}</textarea>
            <button type="button" class="primary" data-copy="muse-request">コピー</button>
          </div>
        </li>
        <li>swap-itemの画面が開いたら、Googleでログインして「許可してつなぐ」を押します。</li>
        <li>
          ツールの許可を選べる場合は、提案への回答（<code>respond_to_proposal</code>）を「常に許可」にせず、毎回確認する設定にします。
        </li>
      </ol>
    </details>
    <p class="note">
      AIの画面の表示は変わることがあります。両方つないでも、同じGoogleアカウントなら同じ商品と提案を扱えます。接続は「<a
        href="/account"
        >アカウント</a
      >」からいつでも解除できます。
    </p>`;
}

export function guidePage(origin: string, nonce: string, viewer: { unanswered: number } | null) {
  return layout(
    "使い方",
    html`<div class="heading narrow">
        <div>
          <h1>持っている物を、欲しい物に。</h1>
          <p>
            手持ちの品と「何となら交換したいか」をAIに伝えると、交換できる相手を探します。2人の交換だけでなく、3人以上で品物が一巡する交換も見つけます。
          </p>
        </div>
      </div>
      <div class="narrow guide-steps">
        ${step(
          1,
          viewer ? "ログイン済みです" : "Googleでログインする",
          viewer
            ? html`<p>
                <a href="/items">みんなの商品</a>や<a href="/items/swipe">スワイプ</a
                >で、交換できる品を見られます。
              </p>`
            : html`<p>初めての方も、Googleアカウントだけで始められます。</p>
                <a class="primary link" href="/login">ログインして始める</a>`,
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
              <li>
                AIが作った商品名や説明、交換の希望、公開範囲を確かめ、同意すると登録されます。
              </li>
            </ol>
            <p class="note">
              動画は音声も含めてほかの利用者が見ます。顔・住所・製造番号や私的な会話が入らないようにしてください。
            </p>`,
        )}
        ${step(
          4,
          "届いた提案に返事をする",
          html`<p>
            交換相手は15分ごとに探します。スワイプで「交換したい」品を選んでおくと、見つかりやすくなります。見つかると「<a
              href="/items/proposals"
              >提案</a
            >」に届くので、動画で品物の状態を確かめ、承認するか見送るかを決めてください。全員が承認すると成立します。返事は取り消せません。
          </p>`,
        )}
        <section class="step">
          <h2>ほかの話しかけ方</h2>
          ${example("毎朝9時に交換の状況を確認して、提案がない日も報告して")}
          ${example("希望メモに合いそうな品を見せて。条件は一緒に決めたい")}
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
                品物のタグと交換条件は、日本語の完全一致で照合します。英語や表記の違うタグになっていたら、直すようAIに伝えてください。
              </dd>
            </div>
            <div>
              <dt>だれに見えるか知りたい</dt>
              <dd>
                検索に公開した品は、動画・商品名・説明・タグがログインした人に見えます。非公開の品も、交換の提案で受け取る相手には見えます。メールアドレスはだれにも見えません。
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
    try {
      await navigator.clipboard.writeText(field.value);
      button.textContent = "コピー済み";
    } catch {
      field.select();
    }
  });
}
`;
