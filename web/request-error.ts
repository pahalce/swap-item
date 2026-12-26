export type Failure = "signed_out" | "no_offer" | "unavailable" | "offline";
export class RequestError extends Error {
  constructor(readonly failure: Failure) {
    super(failure);
  }
}
export const failureOf = (error: unknown): Failure =>
  error instanceof RequestError ? error.failure : "offline";
