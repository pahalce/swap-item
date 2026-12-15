// A failure the caller is expected to handle is a value, as on the server
// (src/modules/shared/domain.ts). Unexpected failures, like a dropped connection, throw.
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });
export const err = <const E>(error: E): { ok: false; error: E } => ({ ok: false, error });
