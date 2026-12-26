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
h1{font-size:30px;letter-spacing:.02em;margin:0}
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
.panel .quiet{border:1px solid #b9bec9;border-radius:12px;padding:10px 20px;font-size:14px}
.panel .quiet:hover{background:#f6f7f9}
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
@media(max-width:730px){.bar,main{padding-inline:18px}.bar{flex-wrap:wrap;gap:0;min-height:56px;padding-inline:20px}.bar.in .brand,.bar.in .guide{display:none}.bar:not(.in){padding-top:12px}nav{gap:20px}nav a{font-size:14px}.end{gap:14px}.heading{margin:26px 0 20px}h1{font-size:25px}.search{width:100%}.search input{flex:1;font-size:16px}.panel{padding:22px;margin:28px auto}}
@media(max-width:560px){.grid{grid-template-columns:1fr;gap:16px}}
`;

const fonts = import.meta.env.DEV ? "/web/fonts.css?direct" : "/app/fonts.css";

export function layout(title: string, body: unknown, loggedIn = true) {
  const link = (path: string, label: string, page = label) =>
    html`<a href="${path}" ${title === page ? html`aria-current="page"` : ""}>${label}</a>`;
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
          <div class="bar${loggedIn ? " in" : ""}">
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
              ${link("/items/swipe", "スワイプ")}${link("/items", "一覧", "みんなの商品")}${link("/items/mine", "自分の商品")}
            </nav>
            <div class="end">
              <a class="guide" href="/guide">使い方</a>
              ${loggedIn ? link("/account", "アカウント") : ""}
            </div>
          </div>
        </header>
        <main>${body}</main>
      </body>
    </html>`;
}
