import { html, raw } from "hono/html";

const styles = `
*{box-sizing:border-box}
body{margin:0;color:#14161c;background:#eceef2;font:15px/1.65 system-ui,"Hiragino Sans",sans-serif}
h1,h2,nav,dt,dd,summary,.primary,.status,.brand,.condition small{font-family:"LINE Seed JP",system-ui,"Hiragino Sans",sans-serif;font-weight:700}
a{color:#14161c;text-underline-offset:4px}
.bar,main{max-width:1200px;margin:auto;padding:0 30px}
.bar,nav,.heading,.brand,.search,.status,footer{display:flex;align-items:center}
.bar{gap:56px;min-height:60px}
.brand{gap:9px;font-size:20px;letter-spacing:-.02em;color:inherit;text-decoration:none}
.brand svg{background:#c92e0f;color:white;border-radius:11px;padding:6px;width:34px;height:34px}
nav{gap:30px}
nav a{padding:10px 0;color:#5b616e;text-decoration:none}
nav a:hover,nav [aria-current]{color:#14161c}
.end{margin-left:auto;display:flex;align-items:center;gap:20px}
.end a{padding:12px 0;font-size:13px;color:#5b616e;text-decoration:none}
button,input{font:inherit;color:inherit}
button{cursor:pointer;border:0;background:transparent;padding:0}
.end a[aria-current]{color:#14161c}
.end a:hover{text-decoration:underline}
main{padding-bottom:64px}
.heading,footer{justify-content:space-between;gap:16px;margin:44px 0 26px}
h1{text-wrap:balance;word-break:auto-phrase;font-size:30px;letter-spacing:.02em;margin:0}
p{margin:4px 0;color:#5b616e;font-size:14px;text-wrap:pretty;word-break:auto-phrase}
.search{background:white;border-radius:17px;padding:5px 5px 5px 15px;gap:10px;color:#5b616e}
input{min-width:0;border:0;background:white;padding:6px;width:215px;font-size:14px}
.primary{background:#14161c;color:white;border-radius:12px;padding:10px 20px;font-size:14px}
.primary:hover{background:#2b2e37}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}
.panel{border-radius:28px;background:white;overflow:hidden;overflow-wrap:anywhere}
.photo{width:100%;aspect-ratio:3/2;display:grid;place-items:center;background:#e2e5eb;color:#5b616e}
.photo img{display:block;width:100%;height:100%;object-fit:cover;min-height:0;min-width:0}
.info{padding:14px 12px 12px}
h2{font-size:18px;line-height:1.45;margin:0 0 10px;white-space:pre-line}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tags span,.status{font-size:12px;background:#eceef2;border-radius:7px;padding:4px 10px;color:#5b616e;max-width:100%}
.status{width:fit-content;font-weight:bold;gap:6px;margin-bottom:12px}
.status:before{content:"";height:7px;width:7px;background:currentColor;border-radius:50%}
.live{color:#14161c}
.pending{color:#b02808;background:#fdebe6}
.condition{margin-top:18px;border-top:1px solid #d9dce3;padding-top:14px;font-size:14px}
.condition small:not(:first-child){margin-top:12px}
.condition small{display:block;color:#5b616e;margin-bottom:4px}
.panel{padding:32px;max-width:520px;margin:64px auto}
.panel input{display:block;width:100%;border:1px solid #b9bec9;padding:12px;border-radius:8px;margin:10px 0 20px}
.panel form{margin-top:24px}
.panel details form{margin-top:8px}
.google{display:flex;align-items:center;justify-content:center;gap:12px;min-height:48px;margin:24px 0 8px;border:1px solid #b9bec9;border-radius:12px;background:white;font-weight:600;text-decoration:none}
.google:hover{background:#f6f7f9}
.google svg{width:20px;height:20px}
.note{font-size:13px}
.notice{background:#fdebe6;color:#b02808;border-radius:12px;padding:12px 16px;margin:16px 0}
.panel .notice{color:#b02808}
.quiet{font-size:14px}
.panel form + p,details + p{margin-top:20px}
.panel summary{min-height:44px;display:list-item;padding:10px 0}
.panel h2{margin:32px 0 8px}
.apps,.grants{margin:0;padding:0;list-style:none}
.apps li{display:flex;align-items:center;justify-content:space-between;gap:16px;border-top:1px solid #d9dce3;padding:12px 0}
.apps small{display:block;color:#5b616e;font-size:13px}
.apps form{margin:0}
.grants{padding-left:1.3em;list-style:disc;font-size:14px}
.grants li{margin:6px 0;text-wrap:pretty;word-break:auto-phrase}
.grants + p{margin-top:16px}
.chosen{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;background:#eceef2;border-radius:12px;padding:14px 16px;margin:16px 0}
.chosen a{font-size:13px}
.answers{display:grid;gap:10px}
.answers button{min-height:48px}
.identity{font-size:17px;font-weight:600;color:#14161c}
:focus-visible{outline:3px solid #14161c;outline-offset:3px}
nav a{white-space:nowrap}
.count{display:inline-grid;place-items:center;min-width:20px;height:20px;margin-left:5px;padding:0 6px;border-radius:10px;background:#c92e0f;color:white;font-size:12px;line-height:1;font-variant-numeric:tabular-nums}
.guide-steps{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.step{background:white;border-radius:28px;padding:26px 28px;overflow-wrap:anywhere}
.step h2{display:flex;align-items:center;gap:12px;margin:0 0 12px;white-space:normal}
.number{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#14161c;color:white;font-size:15px}
.step li{margin:6px 0;color:#3b404b;font-size:14px;text-wrap:pretty;word-break:auto-phrase}.step ol{margin:10px 0;padding-left:1.5em}
.step summary{display:list-item;min-height:44px;padding:10px 0;cursor:pointer}.step details{border-top:1px solid #d9dce3}
.step details + .note{border-top:1px solid #d9dce3;padding-top:14px}
.link{display:inline-block;margin-top:12px;padding:13px 24px;text-decoration:none;font-size:15px}
.copy{display:flex;gap:8px;margin:14px 0 18px}.copy input{flex:1;border:1px solid #b9bec9;border-radius:12px;padding:11px 14px}.copy button{flex:none;min-width:104px}
.copy.message{flex-direction:column;margin:10px 0 14px}.copy textarea{width:100%;resize:none;field-sizing:content;border:1px solid #b9bec9;border-radius:12px;padding:12px 14px;font:inherit;line-height:1.7;color:inherit;background:white}.copy.message button{align-self:flex-start}
blockquote{margin:8px 0;padding:12px 16px;border-radius:16px 16px 16px 4px;background:#eceef2;font-size:14px;text-wrap:pretty;word-break:auto-phrase}
.faq{display:grid;gap:16px;margin:0}.faq dt{font-size:14px}.faq dd{margin-top:2px;font:inherit;font-size:14px;color:#5b616e}
.me svg{display:none;width:24px;height:24px}
.narrow{max-width:760px;margin-inline:auto}
.offers{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.offer{display:flex;align-items:center;gap:16px;background:white;border-radius:24px;padding:14px;text-decoration:none;overflow-wrap:anywhere}
.offer:hover strong{text-decoration:underline;text-underline-offset:4px}
.pair{position:relative;flex:none;width:112px;height:84px}
.thumb{position:absolute;width:78px;height:62px;border-radius:14px;overflow:hidden;background:#e2e5eb;border:2px solid white}
.thumb:first-child{z-index:1;top:0;left:0}.thumb:last-child{right:0;bottom:0}
.thumb img,.thumb video{display:block;width:100%;height:100%;object-fit:cover;background:none}
.words{flex:1;min-width:0;display:grid;gap:3px}
.words .status{margin:0 0 3px;white-space:nowrap}
.words strong{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:16px;line-height:1.45}.words small{color:#5b616e;font-size:13px}
.next{color:#5b616e;font-size:22px}
.past{margin-top:28px}.past summary{min-height:44px;padding:10px 0;cursor:pointer}
.proposal{padding-top:20px}
.proposal h1{margin:0 0 16px}
.back{margin:0 0 20px}.back a{display:inline-block;padding:8px 0;text-decoration:none;color:#5b616e}
.sides{display:grid;grid-template-columns:minmax(0,1fr) 40px minmax(0,1fr);align-items:center;gap:10px}
.sides article{align-self:stretch;background:white;border-radius:28px;padding:8px;overflow-wrap:anywhere}
.sides .photo,.sides video{border-radius:21px;overflow:hidden;font-size:13px}
.sides small,.facts dt{color:#5b616e;font-size:13px}
.sides h2{margin:0 0 6px}
.swap{width:40px;height:40px;padding:8px;border-radius:50%;background:#c92e0f;color:white}
.facts{display:grid;gap:12px;margin:24px 4px}.facts div{min-width:0}
.facts dd{font:inherit}
.proposal>.status:not(.pending){background:white}
.outcome{background:white;border-radius:24px;padding:18px 22px;margin:0 0 20px}.outcome h2{margin:0 0 4px}
.decide{position:sticky;bottom:0;display:grid;grid-template-columns:2fr 1fr;gap:12px;padding:12px 0 calc(12px + env(safe-area-inset-bottom));background:#eceef2}
.decide button,.confirm button{min-height:52px;font-size:15px}
.primary.go{background:#c92e0f}.primary.go:hover{background:#b02808}
.quiet{border:1px solid #b9bec9;border-radius:12px;padding:10px 20px;background:white}.quiet:hover{background:#f6f7f9}
.confirm{width:min(420px,calc(100vw - 32px));border:0;border-radius:28px;padding:26px 24px 22px;color:inherit;background:white;overflow-wrap:anywhere}
.confirm::backdrop{background:rgb(20 22 28 / 45%)}
.confirm form{margin-top:20px}
[role=alert]{color:#b02808}
.grid article{background:white;border-radius:28px;overflow:hidden;overflow-wrap:anywhere;padding:8px}.grid .photo,.grid video{border-radius:21px;overflow:hidden}
.media{max-width:620px;margin:32px auto}
.media button{margin-top:14px}
.media button{width:100%;padding:12px}.media button:disabled{opacity:.5;cursor:default}
.media [hidden],#message:empty{display:none}body:has(#camera) nav{display:none}body:has(#camera) .bar{padding-block:12px}
.media video,article video{width:100%;max-height:420px;background:#14161c}
.media video{margin:14px 0;border-radius:10px}
article video{aspect-ratio:3/2;display:block}
.media [role=status]{margin-top:12px;color:#14161c}
.report{background:white;border-radius:24px;padding:20px 24px;margin-bottom:20px}
.report-head{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:center}
.report h2{margin:0}.report p,.report small{color:#5b616e}
dl{display:flex;flex-wrap:wrap;gap:14px;margin:16px 0}
dl div{flex:1;min-width:108px}dt{font-size:13px}dd{margin:0;font-size:26px;font-weight:bold}dd small{font-size:13px}
.terms{background:white;border-radius:24px;padding:18px 22px;margin:0 0 22px;font-weight:600}
.terms p{font-weight:400}
.info p{margin-bottom:12px;white-space:pre-line}
@media(max-width:960px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.bar{gap:28px}.heading{flex-wrap:wrap}}
@media(max-width:730px){.bar,main{padding-inline:18px}.bar{flex-wrap:wrap;gap:0;min-height:56px;padding-inline:20px}.bar.in .brand,.bar.in .guide{display:none}.bar:not(.in){padding-top:12px}nav{gap:16px}nav a{font-size:14px;padding:12px 0}.me svg{display:block}.me span{display:none}.end a.me{padding:10px 0}.sides{grid-template-columns:minmax(0,1fr)}.swap{justify-self:center;rotate:90deg}.proposal{padding-top:4px}.heading{margin:26px 0 20px}h1{font-size:25px}.search{width:100%}.search input{flex:1;font-size:16px}.step{padding:22px 20px}.panel{padding:22px;margin:28px auto}}
@media(max-width:350px){nav{gap:10px}.offer{gap:12px;padding:12px}.pair{width:88px;height:70px}.thumb{width:62px;height:50px}}
@media(max-width:560px){.grid{grid-template-columns:1fr;gap:16px}}
`;

const fonts = import.meta.env.DEV ? "/web/fonts.css?direct" : "/app/fonts.css";

type Viewer = { unanswered: number };

// `viewer` is null on pages for people who are not logged in.
export function layout(title: string, body: unknown, viewer: Viewer | null) {
  const link = (path: string, label: string, page = label, count = 0) =>
    html`<a href="${path}" ${title === page ? html`aria-current="page"` : ""}
      >${label}${count ? html`<span class="count" aria-label="返事待ち${count}件">${count}</span>` : ""}</a
    >`;
  return html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>${title} | swap-item</title>
        <link rel="stylesheet" href="${fonts}" />
        <style>${raw(styles)}</style>
      </head>
      <body>
        <header>
          <div class="bar${viewer ? " in" : ""}">
            <a class="brand" href="/items"
              ><svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M3 8h17l-5-5M21 16H4l5 5" /></svg
              >swap-item</a
            >
            <nav>
              ${link("/items/swipe", "スワイプ")}${link("/items", "一覧", "みんなの商品")}${link("/items/mine", "自分の商品")}${link("/items/proposals", "提案", "交換の提案", viewer?.unanswered)}
            </nav>
            <div class="end">
              <a class="guide" href="/guide">使い方</a>
              ${
                viewer
                  ? html`<a
                      class="me"
                      href="/account"
                      aria-label="アカウント"
                      ${title === "アカウント" ? html`aria-current="page"` : ""}
                      ><svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></svg
                      ><span>アカウント</span></a
                    >`
                  : ""
              }
            </div>
          </div>
        </header>
        <main>${body}</main>
      </body>
    </html>`;
}
