// Vite writes this placeholder into the app's HTML (`html.cspNonce` in vite.config.ts).
// The Worker swaps it for a fresh nonce on every response.
/** @public vite.config.ts writes this into the built HTML. */
export const noncePlaceholder = "__CSP_NONCE__";

// The single-page app's HTML is a static asset, but it is served through the Worker so
// each response carries its own nonce and the security headers.
export async function appShell(assets: Pick<Fetcher, "fetch">, origin: string, nonce: string) {
  const page = await assets.fetch(new URL("/index.html", origin));
  if (!page.ok) {
    return null;
  }
  return (await page.text()).replaceAll(noncePlaceholder, nonce);
}
