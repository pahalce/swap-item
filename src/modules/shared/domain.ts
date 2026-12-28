import type { InferOutput } from "valibot";
import { brand, minLength, number, pipe, string, transform } from "valibot";

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });
export const err = <const E>(error: E): { ok: false; error: E } => ({ ok: false, error });

export const ownerId = pipe(string(), minLength(1), brand("OwnerId"));
export type OwnerId = InferOutput<typeof ownerId>;

export const digest = pipe(string(), minLength(1), brand("Digest"));
export type Digest = InferOutput<typeof digest>;

export const some = pipe(
  number(),
  transform((count) => count > 0),
);
