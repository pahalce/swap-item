import type { InferOutput } from "valibot";
import { brand, minLength, pipe, string } from "valibot";

// A failure is a value the caller must handle. Error codes are string literals;
// the inbound adapter turns them into messages.
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });
export const err = <const E>(error: E): { ok: false; error: E } => ({ ok: false, error });

// Brands keep identifiers from being swapped: all of them are strings at runtime.
export const ownerId = pipe(string(), minLength(1), brand("OwnerId"));
export type OwnerId = InferOutput<typeof ownerId>;

// A SHA-256 digest in hex. Stores keep digests, never the secret they were made from.
export const digest = pipe(string(), minLength(1), brand("Digest"));
export type Digest = InferOutput<typeof digest>;
