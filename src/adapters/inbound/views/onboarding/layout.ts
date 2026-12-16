import { html, raw } from "hono/html";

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

export function page(title: string, body: unknown, nonce?: string) {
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
