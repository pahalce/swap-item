import { brand, object, pipe, regex, string } from "valibot";
import type { InferOutput } from "valibot";

// Signing in takes a few minutes at most; staying signed in should not need attention.
export const loginLifetimeMs = 10 * 60 * 1000;
export const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;

// Where to go after signing in: always a path of this site, never another origin.
// Browsers read "//host" and "/\host" as another origin.
export const returnPath = pipe(string(), regex(/^\/(?![/\\])[^\\\p{Cc}]*$/u), brand("ReturnPath"));
export type ReturnPath = InferOutput<typeof returnPath>;

// The subject identifies the person. The email can change, so it is only shown.
export type Identity = { subject: string; email: string | null };

// The one-time values an answer from Google must match.
export const login = object({ nonce: string(), verifier: string(), returnTo: returnPath });
export type Login = InferOutput<typeof login>;
