import { RequestError } from "./request-error.ts";

const timeoutMs = 10_000;

export async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(path, { signal: AbortSignal.timeout(timeoutMs), ...init }).catch(
    () => null,
  );
  if (!response || response.status >= 500) {
    throw new RequestError("offline");
  }
  if (response.status === 401) {
    throw new RequestError("signed_out");
  }
  if (response.status === 404) {
    throw new RequestError("no_offer");
  }
  if (!response.ok) {
    throw new RequestError("unavailable");
  }
  return response;
}
