import type { Context } from "hono";

export function sameOrigin(c: Context) {
  const origin = c.req.header("Origin");
  return !origin || origin === new URL(c.req.url).origin;
}

const referrerPolicyKeepingOriginOnFormPosts = "same-origin";

export function protect(
  c: Context,
  nonce = "",
  images = false,
  bundle = false,
  formAction = " form-action 'self';",
) {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", referrerPolicyKeepingOriginOnFormPosts);
  c.header("X-Robots-Tag", "noindex");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Permissions-Policy", "camera=(), geolocation=(), microphone=()");
  const scripts = [bundle && "'self'", nonce && `'nonce-${nonce}'`].filter(Boolean).join(" ");
  c.header(
    "Content-Security-Policy",
    `default-src 'none'; ${images ? "img-src 'self' https:; media-src 'self' blob:; connect-src 'self'; font-src 'self';" : ""} style-src ${images ? "'self' " : ""}'unsafe-inline'; script-src ${scripts || "'none'"};${formAction} frame-ancestors 'none'; base-uri 'none'`,
  );
}
