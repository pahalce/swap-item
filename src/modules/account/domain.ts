import { brand, object, pipe, regex, string } from "valibot";
import type { InferOutput } from "valibot";

export const loginLifetimeMs = 10 * 60 * 1000;
export const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;

export const returnPath = pipe(string(), regex(/^\/(?![/\\])[^\\\p{Cc}]*$/u), brand("ReturnPath"));
export type ReturnPath = InferOutput<typeof returnPath>;

export type Identity = { subject: string; email: string | null };

export const login = object({ nonce: string(), verifier: string(), returnTo: returnPath });
export type Login = InferOutput<typeof login>;
