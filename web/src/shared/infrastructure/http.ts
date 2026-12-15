// The one place the app touches the network. Data access functions take an `Http`
// instead of calling `fetch`, so tests pass a function that returns canned responses.
export type Http = (path: string, init?: RequestInit) => Promise<Response>;

export const browserHttp: Http = (path, init) =>
  fetch(path, { credentials: "same-origin", ...init });

// Runs `notify` whenever a response says the session is gone, so the app can show the
// login form no matter which request found out.
export function watchUnauthorized(http: Http, notify: () => void): Http {
  return async (path, init) => {
    const response = await http(path, init);
    if (response.status === 401) {
      notify();
    }
    return response;
  };
}
