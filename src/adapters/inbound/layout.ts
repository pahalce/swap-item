import { staticHeader } from "../../../web/static-header.tsx";
import type { Section } from "../../../web/static-header.tsx";
import { fonts, headerStyles } from "../../../web/fonts.ts";
import { html, raw } from "hono/html";

const styles = `
*{box-sizing:border-box}
html{scrollbar-gutter:stable}
body{margin:0;padding-inline:env(safe-area-inset-left,0px) env(safe-area-inset-right,0px);color:#14161c;background:#eceef2;font:.9375rem/1.65 system-ui,"Hiragino Sans",sans-serif}
h1,h2,dt,dd,summary,.primary,.status,.memo small{font-family:"LINE Seed JP",system-ui,"Hiragino Sans",sans-serif;font-weight:700}
a{color:#14161c;text-underline-offset:4px}
main{max-width:1200px;margin:auto;padding:0 30px}
.heading,.search,.status,footer{display:flex;align-items:center}
button,input{font:inherit;color:inherit}
button{cursor:pointer;border:0;background:transparent;padding:0}
main{padding-bottom:64px}
.heading,footer{justify-content:space-between;gap:16px;margin:36px 0 26px}
h1{text-wrap:balance;word-break:auto-phrase;font-size:1.875rem;line-height:1.3;letter-spacing:-.01em;margin:0}
p{margin:4px 0;color:#5b616e;font-size:.875rem;text-wrap:pretty;word-break:auto-phrase}
.search{background:white;border-radius:17px;padding:5px 5px 5px 15px;gap:10px;color:#5b616e}
input{min-width:0;border:0;background:white;padding:6px;width:215px;font-size:.875rem}
.primary{background:#14161c;color:white;border-radius:12px;padding:10px 20px;font-size:.875rem}
@media(hover:hover) and (pointer:fine){.primary:hover{background:#2b2e37}.primary.go:hover{background:#b02808}.quiet:hover{background:#f6f7f9}}
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}
.panel{border-radius:28px;background:white;overflow:hidden;overflow-wrap:anywhere}
.photo{width:100%;aspect-ratio:3/2;display:grid;place-items:center;background:#e2e5eb;color:#5b616e}
.photo img{display:block;width:100%;height:100%;object-fit:cover;min-height:0;min-width:0}
.info{padding:14px 12px 12px}
h2{font-size:1.125rem;line-height:1.45;margin:0 0 10px;white-space:pre-line}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tags span,.status{font-size:.75rem;background:#eceef2;border-radius:7px;padding:4px 10px;color:#5b616e;max-width:100%}
.status{width:fit-content;font-weight:bold;gap:6px;margin-bottom:12px}
.status:before{content:"";height:7px;width:7px;background:currentColor;border-radius:50%}
.live{color:#14161c}
.memo{margin-top:18px;border-top:1px solid #d9dce3;padding-top:14px;font-size:.875rem}
.memo small{display:block;color:#5b616e;margin-bottom:4px}
.panel{padding:32px;max-width:520px;margin:64px auto}
.panel input{display:block;width:100%;border:1px solid #858c9b;padding:12px;border-radius:8px;margin:10px 0 20px}
.panel form{margin-top:24px}
.panel details form{margin-top:8px}
.google{display:flex;align-items:center;justify-content:center;gap:12px;min-height:48px;margin:24px 0 8px;border:1px solid #b9bec9;border-radius:12px;background:white;font-weight:600;text-decoration:none}
.google:hover{background:#f6f7f9}
.google svg{flex:none;width:20px;height:20px}
.note{font-size:.8125rem}
.notice{background:#fdebe6;color:#b02808;border-radius:12px;padding:12px 16px;margin:16px 0}
.panel .notice{color:#b02808}
.quiet{font-size:.875rem}
.panel form + p,details + p{margin-top:20px}
.panel summary{min-height:44px;display:list-item;padding:10px 0}
.panel h2{margin:32px 0 8px}
.apps,.grants{margin:0;padding:0;list-style:none}
.apps li{display:flex;align-items:center;justify-content:space-between;gap:16px;border-top:1px solid #d9dce3;padding:12px 0}
.apps small{display:block;color:#5b616e;font-size:.8125rem}
.apps form{margin:0}
.grants{padding-left:1.3em;list-style:disc;font-size:.875rem}
.grants li{margin:6px 0;text-wrap:pretty;word-break:auto-phrase}
.grants + p{margin-top:16px}
.chosen{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;background:#eceef2;border-radius:12px;padding:14px 16px;margin:16px 0}
.chosen a{font-size:.8125rem}
.answers{display:grid;gap:10px}
.answers button{min-height:48px}
.identity{font-size:1.0625rem;font-weight:600;color:#14161c}
:focus-visible{outline:3px solid #14161c;outline-offset:3px}
.guide-steps{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.step{background:white;border-radius:28px;padding:26px 28px;overflow-wrap:anywhere}
.step h2{display:flex;align-items:center;gap:12px;margin:0 0 12px;white-space:normal}
.number{flex:none;display:grid;place-items:center;width:max(30px,1.6em);min-height:max(30px,1.6em);border-radius:50%;background:#14161c;color:white;font-size:.9375rem}
.step li{margin:6px 0;color:#3b404b;font-size:.875rem;text-wrap:pretty;word-break:auto-phrase}.step ol{margin:10px 0;padding-left:1.5em}
.step summary{display:list-item;min-height:44px;padding:10px 0;cursor:pointer}.step details{border-top:1px solid #d9dce3}
.step details + .note{border-top:1px solid #d9dce3;padding-top:14px}
.link{display:inline-block;margin-top:12px;padding:13px 24px;text-decoration:none;font-size:.9375rem}
.copy{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 4px}.copied{min-height:1lh;margin:0 0 4px}.copy input{flex:1 1 7rem;border:1px solid #858c9b;border-radius:12px;padding:11px 14px}.copy button{flex:none;min-width:104px}
.copy.message{flex-direction:column;margin:10px 0 4px}.copy textarea{width:100%;resize:none;field-sizing:content;border:1px solid #858c9b;border-radius:12px;padding:12px 14px;font:inherit;line-height:1.7;color:inherit;background:white}.copy.message button{align-self:flex-start}
blockquote{margin:8px 0;padding:12px 16px;border-radius:16px 16px 16px 4px;background:#eceef2;font-size:.875rem;text-wrap:pretty;word-break:auto-phrase}
.faq{display:grid;gap:16px;margin:0}.faq dt{font-size:.875rem}.faq dd{margin-top:2px;font:inherit;font-size:.875rem;color:#5b616e}
.narrow{max-width:760px;margin-inline:auto}
.primary.go,.primary.go:hover{background:#c92e0f}
.quiet{border:1px solid #b9bec9;border-radius:12px;padding:10px 20px;background:white}
[role=alert]{color:#b02808}
.cards article{background:white;border-radius:28px;overflow:hidden;overflow-wrap:anywhere;padding:8px}.cards .photo,.cards video{border-radius:21px;overflow:hidden}
.media{max-width:620px;margin:32px auto}
.media button{margin-top:14px}
.media button{width:100%;padding:12px}.media button:disabled{opacity:.5;cursor:default}
.media [hidden],#message:empty{display:none}body:has(#camera) nav{display:none}
.media video,article video{width:100%;max-height:420px;background:#14161c}
.media video{margin:14px 0;border-radius:10px}
#camera video{height:420px}
article video{aspect-ratio:3/2;display:block}
.media [role=status]{margin-top:12px;color:#14161c}
.report{background:white;border-radius:24px;padding:20px 24px;margin-bottom:20px}
.report-head{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:center}
.report h2{margin:0}.report p,.report small{color:#5b616e}
dl{display:flex;flex-wrap:wrap;gap:14px;margin:16px 0}
dl div{flex:1;min-width:108px}dt{font-size:.8125rem}dd{margin:0;font-size:1.625rem;font-weight:bold}dd small{font-size:.8125rem}
.terms{background:white;border-radius:24px;padding:18px 22px;margin:0 0 22px;font-weight:600}
.terms p{font-weight:400}
.info p{margin-bottom:12px;white-space:pre-line}
@media(max-width:60rem){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}.heading{flex-wrap:wrap}}
@media(max-width:45.625rem){main{padding-inline:18px}.heading{margin:22px 0 20px}h1{font-size:min(1.5rem,12vw);line-height:1.35}.search{width:100%}.search{flex-wrap:wrap}.search input{flex:1 1 7rem;font-size:max(16px,1rem)}.step{padding:22px 20px}.panel{padding:22px;margin:28px auto}}
@media(max-width:35rem){.cards{grid-template-columns:1fr;gap:16px}}
`;

const brand = html`<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="stylesheet" href="${headerStyles}" />
  <link rel="stylesheet" href="${fonts}" />`;

type Viewer = { unanswered: number };

export function layout(
  title: string,
  body: unknown,
  viewer: Viewer | null,
  { section = "other", head = "" }: { section?: Section; head?: unknown } = {},
) {
  return html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
        <meta name="theme-color" content="#eceef2" />
        <title>${title} | swap-item</title>
        ${brand}
        <style>${raw(`@layer pages{${styles}}`)}</style>
        ${head}
      </head>
      <body>
        ${raw(staticHeader(section, viewer))}
        <main>${body}</main>
      </body>
    </html>`;
}
