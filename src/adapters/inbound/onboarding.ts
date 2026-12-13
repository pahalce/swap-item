import { html, raw } from "hono/html";
import { INVITATION_LIFETIME_MS } from "../../modules/onboarding/domain.ts";

const INVITATION_LIFETIME_DAYS = INVITATION_LIFETIME_MS / 86_400_000;

// Pages for invited people: the public guide, the invitation, and the one-time
// keys. The guide and the keys page share the connection and usage steps.

const style = `
:root{color-scheme:light dark;--bg:#fafaf7;--fg:#1d1d1b;--muted:#5f5f5a;--card:#fff;--line:#deded8;--accent:#1f6f50;--warn:#8a4b00;--warn-bg:#fff4e0}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--fg:#ececea;--muted:#a3a39d;--card:#1f1f1d;--line:#34342f;--accent:#6fcf9f;--warn:#ffc46b;--warn-bg:#2d2414}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.75 system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:1.6rem;line-height:1.4;margin:0 0 8px}
h2{font-size:1.2rem;margin:40px 0 12px}
h3{font-size:1rem;margin:20px 0 8px}
p,li{color:var(--fg)}
.lead,.note{color:var(--muted)}
section.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:16px 0}
ol,ul{padding-left:1.4em}
li{margin:4px 0}
.warn{background:var(--warn-bg);color:var(--warn);border-radius:8px;padding:12px 16px}
.warn strong{color:inherit}
button{font:inherit;cursor:pointer;border-radius:8px}
.primary{background:var(--accent);color:var(--bg);border:0;padding:12px 24px;font-weight:600}
.field{margin:12px 0}
.field label,.field .label{display:block;font-size:.875rem;color:var(--muted)}
.placeholder{margin:4px 0 0;padding:8px;border:1px dashed var(--line);border-radius:8px;color:var(--muted);font-size:.9rem}
a{color:var(--accent)}
.row{display:flex;gap:8px}
.row input{flex:1;min-width:0;font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--fg)}
.row button{border:1px solid var(--line);background:var(--card);color:var(--fg);padding:0 12px;white-space:nowrap}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;overflow-wrap:anywhere}
blockquote{margin:8px 0;padding:8px 12px;border-left:3px solid var(--accent);background:var(--card)}
`;

function page(title: string, body: unknown, nonce?: string) {
  const script = nonce
    ? html`<script nonce="${nonce}">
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
      </script>`
    : "";
  return html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>${title}</title>
        <style>
          ${raw(style)}
        </style>
      </head>
      <body>
        <main>${body}</main>
        ${script}
      </body>
    </html>`;
}

function copyField(id: string, label: string, value: string) {
  return html`<div class="field">
    <label for="${id}">${label}</label>
    <div class="row">
      <input id="${id}" value="${value}" readonly spellcheck="false" autocomplete="off" />
      <button type="button" data-copy="${id}">コピー</button>
    </div>
  </div>`;
}

export function welcomePage() {
  return page(
    "swap-itemへの招待",
    html`<h1>swap-itemへようこそ</h1>
      <p class="lead">
        ChatGPTやMuseに手持ちの品と「何となら交換したいか」を伝えるだけで、AIが他の利用者との交換を探します。交換するかどうかは、提案を見てあなたが決めます。
      </p>

      <h2>はじめるまでの流れ</h2>
      <ol>
        <li>この画面で、あなた専用の接続用の鍵を発行する</li>
        <li>ChatGPTかMuse（両方でも可）に、表示された接続情報を登録する</li>
        <li>AIのリンクで撮影し、チャットで希望と登録内容を確認する</li>
        <li>届いた交換の提案を確認し、承認または辞退する</li>
      </ol>

      <section class="card">
        <h3>発行する前に</h3>
        <ul>
          <li>
            鍵は<strong>この後の画面で一度だけ</strong>表示されます。自分の端末で開き、そのまま設定してください。
          </li>
          <li>発行するとこの招待リンクは使えなくなります。</li>
          <li>
            鍵を持っている人は、あなたとして品物の登録や提案の承認ができます。他人に渡したり、チャットに貼ったりしないでください。
          </li>
        </ul>
      </section>

      <p class="note">設定の詳しい手順は <a href="/guide">使い方ガイド</a> で先に確認できます。</p>

      <form method="post">
        <button class="primary" type="submit">接続用の鍵を発行する</button>
      </form>`,
  );
}

export function keysPage(
  origin: string,
  keys: { owner: string; chatgpt: string; muse: string },
  nonce: string,
) {
  return page(
    "swap-itemの接続設定",
    html`<h1>接続用の鍵を発行しました</h1>
      <p class="warn">
        <strong>この画面を閉じると鍵は二度と表示されません。</strong
        >先に下の手順で設定を済ませてください。2つの鍵はどちらもあなたの品物と提案につながります。
      </p>
      ${connectionSteps(origin, {
        chatgpt: copyField(
          "chatgpt",
          "ChatGPT用の接続URL（鍵を含みます）",
          `${origin}/mcp/${keys.chatgpt}`,
        ),
        muse: copyField("muse-key", "Bearerトークン（Muse用の鍵）", keys.muse),
      })}
      <p><a href="/items">みんなの商品</a>　<a href="/items/mine">自分の商品</a></p>
      ${usageGuide()}
      <p class="note">
        あなたの利用者ID: <code>${keys.owner}</code><br />
        運営に問い合わせるときに伝えてください。鍵ではないので、知られても操作はされません。
      </p>
      <p class="note">
        この手順は鍵を除いて <a href="/guide">使い方ガイド</a> でいつでも読み返せます。
      </p>`,
    nonce,
  );
}

export function guidePage(origin: string, nonce: string) {
  return page(
    "swap-itemの使い方",
    html`<h1>swap-itemの使い方</h1>
      <p><a href="/items">みんなの商品</a>　<a href="/items/mine">自分の商品</a></p>
      <p class="lead">
        ChatGPTやMuseに手持ちの品と「何となら交換したいか」を伝えるだけで、AIが他の利用者との交換を探します。2人の直接交換だけでなく、3人以上で品物が一巡する交換も探します。交換するかどうかは、提案を見てあなたが決めます。
      </p>

      <h2>はじめるまでの流れ</h2>
      <ol>
        <li>
          下の「利用を始める」を押して、あなた専用の接続用の鍵を発行する（運営から招待URLを受け取った場合は、そちらからでも同じです）
        </li>
        <li>表示された接続情報を、下の手順でChatGPTかMuse（両方でも可）に登録する</li>
        <li>AIの案内で商品を撮影し、マッチングレポートで進み具合を確認する</li>
      </ol>
      <section class="card">
        <h3>利用を始める</h3>
        <ul>
          <li>
            鍵は<strong>次の画面で一度だけ</strong>表示されます。自分の端末で開き、そのまま設定してください。
          </li>
          <li>
            鍵を持っている人は、あなたとして品物の登録や提案の承認ができます。他人に渡したり、チャットに貼ったりしないでください。
          </li>
          <li>
            押すたびに新しい利用者として登録されます。すでに鍵を持っている場合は押さないでください。
          </li>
        </ul>
        <form method="post" action="/start">
          <button class="primary" type="submit">利用を始める（鍵を発行する）</button>
        </form>
      </section>
      <p class="note">
        このページには鍵は表示されません。設定には、鍵の発行画面で控えた接続情報を使ってください。
      </p>
      ${connectionSteps(origin, {
        chatgpt: placeholder(
          "ChatGPT用の接続URL",
          "鍵の発行画面で表示された「ChatGPT用の接続URL」（鍵を含みます）",
        ),
        muse: placeholder("Bearerトークン（Muse用の鍵）", "鍵の発行画面で表示された「Muse用の鍵」"),
      })}
      ${usageGuide()}`,
    nonce,
  );
}

function placeholder(label: string, text: string) {
  return html`<div class="field">
    <span class="label">${label}</span>
    <p class="placeholder">${text}</p>
  </div>`;
}

function connectionSteps(origin: string, fields: { chatgpt: unknown; muse: unknown }) {
  return html` <h2>ChatGPTで使う</h2>
    <section class="card">
      ${fields.chatgpt}
      <ol>
        <li>
          Web版のChatGPTで「Plugins」を開き、＋ボタンから「Add custom MCP server」を選びます。
        </li>
        <li>名前に「swap-item」と入力します。</li>
        <li>「Connection」に上の接続URLを貼り付けます。</li>
        <li>認証の設定では、認証なしを選びます（鍵はURLに含まれています）。</li>
        <li>
          注意事項を確認して「I understand and want to continue」にチェックし、「Create as a
          plugin」を選びます。<code>register_item</code> などのツールが表示されれば完了です。
        </li>
        <li>
          新しいチャットで「@」を入力して swap-item
          を選んでから話しかけます。選択はメッセージごとに必要です。
        </li>
      </ol>
      <p class="note">
        カスタムMCPサーバーはChatGPT
        Business・Enterprise・EduのWeb版で使えます。ワークスペースで「Create plugins with
        MCPs」の権限が必要です。URLに鍵が含まれるため、作ったプラグインはワークスペースに公開・共有しないでください。
      </p>
    </section>

    <h2>Museで使う</h2>
    <section class="card">
      ${copyField("muse-url", "MCPサーバーのURL", `${origin}/mcp`)} ${fields.muse}
      <ol>
        <li>Museの設定からコネクターを開き、カスタムコネクターを追加します。</li>
        <li>サーバーのURLに上のMCPサーバーのURLを入力します。</li>
        <li>認証にBearerトークンを選び、Muse用の鍵を入力します。</li>
        <li>
          MCPのURLを登録できない場合は、API仕様のURLに
          <code>${origin}/openapi.json</code> を指定し、同じBearerトークンを設定します。
        </li>
        <li>
          ツールの許可では、提案への回答（<code>respond_to_proposal</code>）を「常に許可」にせず、毎回確認する設定にします。
        </li>
      </ol>
      <p class="note">
        鍵は秘密情報を安全に保存できる設定欄にだけ入力し、会話には貼らないでください。
      </p>
    </section>`;
}

function usageGuide() {
  return html` <h2>会話から交換を始める</h2>
    <blockquote>
      黒いカメラを交換に出したい。洗濯機がほしいけど、ほかにも価値の高いものがあれば教えて
    </blockquote>
    <p>
      AIに「出品したい」と伝え、撮影リンクを開いてカメラを許可してください。明るい場所で、品物全体、メーカー・型番、傷や汚れ、動く様子を順に10〜20秒ほど撮影します。顔・住所・製造番号や私的な会話が入らないようにしてください。
    </p>
    <p>
      撮影を確定したら元のチャットで「撮影したよ」と伝えます。リンク先の動画を読めるAIが商品タイトル・説明・タグを作ります。希望と公開範囲を確認し、同意すると音声を含む元動画と一緒に登録されます。希望が曖昧な場合は下書きになり、会話で条件を決めてから探索が始まります。
    </p>
    <h2>定期報告を受け取る</h2>
    <blockquote>毎朝9時（日本時間）に交換の状況を確認して、提案がない日も報告して</blockquote>
    <p>
      MuseやChatGPTの定期タスクでこの接続を使える場合は、AIが指定の時刻に確認して報告します。予約できたかチャットで確認してください。使えない場合は「マッチング状況を教えて」と聞くと確認できます。
    </p>
    <h2>ほかの話しかけ方</h2>
    <blockquote>希望メモに合いそうな品を見せて。条件は一緒に決めたい</blockquote>
    <blockquote>キャンプでお湯を沸かせるものを探して</blockquote>
    <blockquote>交換の提案を見せて</blockquote>
    <blockquote>さっき登録した本を削除して</blockquote>
    <ul>
      <li>
        品物のタグと交換条件は日本語の完全一致で照合します。英語や表記の違うタグでは交換相手が見つからないため、AIが英語で設定した場合は日本語に直すよう伝えてください。
      </li>
      <li>
        交換相手は15分ごとに探します。<a href="/items/mine">自分の商品</a>でも状況を確認できます。
      </li>
      <li>
        提案には渡す品・受け取る品・人数・条件に合う理由が示されます。承認するかどうかは、動画で品物の状態も確かめてからあなたが明示的に伝えてください。回答は取り消せません。
      </li>
      <li>
        検索公開すると、動画と音声・タイトル・説明・タグが登録者の商品一覧に表示されます。非公開でも提案でこの品を受け取る相手は動画を確認できます。氏名や住所などの個人情報を含めないでください。
      </li>
    </ul>

    <h2>困ったときは</h2>
    <p>
      鍵が漏れた、端末をなくしたなどの場合は、利用者IDを添えて運営に連絡してください。鍵を無効にして、品物と提案を引き継いだまま新しい鍵を発行できる招待リンクを渡します。
    </p>`;
}

export function unavailablePage() {
  return page(
    "招待リンクが無効です",
    html`<h1>この招待リンクは使えません</h1>
      <p>
        リンクの有効期限（発行から${INVITATION_LIFETIME_DAYS}日）が切れているか、すでに鍵の発行に使われています。招待をくれた運営に新しい招待リンクを依頼するか、<a
          href="/guide"
          >使い方ガイド</a
        >から利用を始めてください。
      </p>`,
  );
}
