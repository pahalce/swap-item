import { html } from "hono/html";

export function copyField(id: string, label: string, value: string) {
  return html`<div class="field">
    <label for="${id}">${label}</label>
    <div class="row">
      <input id="${id}" value="${value}" readonly spellcheck="false" autocomplete="off" />
      <button type="button" data-copy="${id}">コピー</button>
    </div>
  </div>`;
}

export function connectionSteps(origin: string, fields: { chatgpt: unknown; muse: unknown }) {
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

export function usageGuide() {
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
