import { html, raw } from "hono/html";

const styles = `
*{box-sizing:border-box}
body{margin:0;color:#1d342f;background:#f8f9f6;font:15px/1.65 system-ui,"Hiragino Sans",sans-serif}
a{color:#166950;text-underline-offset:4px}
header{background:white;border-bottom:1px solid #dfe6df}
.bar,main{max-width:1200px;margin:auto;padding:0 30px}
.bar,nav,.heading,.brand,.search,.status,footer{display:flex;align-items:center}
.bar{gap:56px;min-height:60px}
.brand{gap:9px;font-size:23px;font-weight:750;letter-spacing:-1px;text-decoration:none}
.brand svg{background:#166950;color:white;border-radius:11px;padding:6px;width:36px;height:36px}
nav{gap:30px}
nav a{padding:23px 2px 20px;border-bottom:3px solid transparent;font-weight:600;color:#64716b;text-decoration:none}
nav a:hover,nav [aria-current]{border-color:#197455;color:#166950}
.end{margin-left:auto;display:flex;align-items:center;gap:20px}
.end a,.end button{font-size:13px;color:#50635a;text-decoration:none}
button,input{font:inherit;color:inherit}
button{cursor:pointer;border:0;background:transparent;padding:0}
.end button{border-left:1px solid #dce2dd;padding-left:20px}
.end a:hover,.end button:hover{text-decoration:underline}
main{padding-bottom:64px}
.heading,footer{justify-content:space-between;gap:16px;margin:44px 0 26px}
h1{font-size:30px;letter-spacing:.02em;margin:0}
p{margin:4px 0;color:#607069;font-size:14px}
.search{background:white;border:1px solid #ccd8cf;border-radius:12px;padding:5px 5px 5px 15px;gap:10px;color:#63776c}
input{min-width:0;border:0;background:white;padding:6px;width:215px;font-size:14px}
.primary{background:#166950;color:white;border-radius:8px;padding:8px 20px;font-weight:bold;font-size:14px}
.primary:hover{background:#10523e}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}
article,details.panel{margin:0 0 24px;padding:18px 22px}summary{cursor:pointer;color:#166950;font-weight:bold}details form{margin-top:16px}
.panel{border-radius:17px;border:1px solid #dee5de;background:white;overflow:hidden;overflow-wrap:anywhere;box-shadow:0 2px 4px #1f452608}
.photo{width:100%;aspect-ratio:3/2;display:grid;place-items:center;background:#edf1ed;color:#607069}
.photo img{display:block;width:100%;height:100%;object-fit:cover;min-height:0;min-width:0}
.info{padding:18px 20px 21px}
h2{font-size:16px;line-height:1.65;margin:0 0 13px;white-space:pre-line}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tags span,.status{font-size:12px;background:#f1f4f0;border-radius:7px;padding:4px 10px;color:#496057;max-width:100%}
.status{width:fit-content;font-weight:bold;gap:6px;margin-bottom:12px}
.status:before{content:"";height:7px;width:7px;background:currentColor;border-radius:50%}
.live{color:#106345;background:#def3e8}
.pending{color:#925000;background:#fff0d6}
.condition{margin-top:18px;border-top:1px solid #e4e9e4;padding-top:14px;font-size:14px}
.condition small:not(:first-child){margin-top:12px}
.condition small{display:block;color:#61776e;margin-bottom:4px}
.panel{padding:32px;max-width:520px;margin:64px auto}
.panel input{display:block;width:100%;border:1px solid #bbcabe;padding:12px;border-radius:8px;margin:10px 0 20px}
.panel form{margin-top:24px}
[role=alert]{color:#a32716}
.grid article{border:1px solid #dee5de;background:white;border-radius:16px;overflow:hidden;overflow-wrap:anywhere;padding:0;margin:0}
.media{max-width:620px;margin:32px auto}
.media .tags,.media button{margin-top:14px}
.media button{width:100%;padding:12px}.media button:disabled{opacity:.5;cursor:default}
.media [hidden],#message:empty{display:none}body:has(#camera) nav{display:none}body:has(#camera) .bar{padding-block:12px}
.media video,article video{width:100%;max-height:420px;background:#102520}
.media video{margin:14px 0;border-radius:10px}
article video{aspect-ratio:3/2;display:block}
.media [role=status]{margin-top:12px;color:#166950}
.report{background:#e3f2e9;border:1px solid #c7e2d1;border-radius:16px;padding:20px 24px;margin-bottom:20px}
.report-head{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:center}
.report h2{margin:0;color:#10523e}.report p,.report small{color:#365d4c}
dl{display:flex;flex-wrap:wrap;gap:14px;margin:16px 0}
dl div{flex:1;min-width:108px}dt{font-size:13px}dd{margin:0;font-size:26px;font-weight:bold}dd small{font-size:13px}
.terms{background:white;border:1px solid #dce6de;border-radius:14px;padding:18px 22px;margin:0 0 22px;font-weight:600}
.info p{margin-bottom:14px;white-space:pre-line}
@media(max-width:960px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.bar{gap:28px}.heading{flex-wrap:wrap}}
@media(max-width:730px){.bar,main{padding-inline:18px}.bar{flex-wrap:wrap;gap:0;padding-top:12px}.brand{font-size:20px}nav{order:3;width:100%;gap:24px}nav a{padding:15px 0 10px;font-size:14px}.end{gap:12px}.end button{padding-left:12px}.heading{margin:26px 0 20px}h1{font-size:25px}.search{width:100%}.search input{flex:1;font-size:16px}.panel{padding:22px;margin:28px auto}}
@media(max-width:560px){.grid{grid-template-columns:1fr;gap:16px}}
`;

export function layout(title: string, body: unknown, loggedIn = true) {
  const link = (path: string, label: string) =>
    html`<a href="${path}" ${title === label ? html`aria-current="page"` : ""}>${label}</a>`;
  return html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>${title} | swap-item</title>
        <style>${raw(styles)}</style>
      </head>
      <body>
        <header>
          <div class="bar">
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
            <nav>${link("/items", "みんなの商品")}${link("/items/mine", "自分の商品")}</nav>
            <div class="end">
              <a href="/guide">使い方</a
              >${loggedIn ? html`<form method="post" action="/items/logout"><button>ログアウト</button></form>` : ""}
            </div>
          </div>
        </header>
        <main>${body}</main>
      </body>
    </html>`;
}
