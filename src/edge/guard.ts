import type { Context } from "hono";

export function sameOrigin(c: Context) {
  const origin = c.req.header("Origin");
  return !origin || origin === new URL(c.req.url).origin;
}

// These pages are personal: never cache, index, frame or leak them via Referer.
// "same-origin" rather than "no-referrer": under no-referrer browsers send `Origin: null`
// on form POSTs, which sameOrigin() rejects with 403.
export function protect(
  c: Context,
  nonce = "",
  images = false,
  bundle = false,
  formAction = " form-action 'self';",
) {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex");
  const scripts = bundle ? "'self'" : `'${nonce ? "nonce-" + nonce : "none"}'`;
  c.header(
    "Content-Security-Policy",
    `default-src 'none'; ${images ? "img-src 'self' https:; media-src 'self' blob:; connect-src 'self'; font-src 'self';" : ""} style-src ${images ? "'self' " : ""}'unsafe-inline'; script-src ${scripts};${formAction} frame-ancestors 'none'; base-uri 'none'`,
  );
}
