import { afterEach, beforeAll, beforeEach, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { fakeGoogle } from "./fake-google.ts";

export const origin = "https://swap.test";

type Google = Awaited<ReturnType<typeof fakeGoogle>>;

// Workerは公開鍵を覚えておくため、同じプロセスのテストは同じ鍵を使う。
const shared = fakeGoogle();

/** WorkerからGoogleへの通信を代わりに受ける。 */
export function setupGoogle() {
  let google: Google;
  beforeAll(async () => {
    google = await shared;
  });
  beforeEach(() => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const { status, json } = await google.fetch(request.url, await request.text());
      return Response.json(json, { status });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  return {
    approve: (...args: Parameters<Google["approve"]>) => google.approve(...args),
    /** ログインを終えたブラウザのCookie。 */
    async signIn(env: object, subject = "google-user") {
      const started = await app.request(origin + "/login/google", {}, env);
      const back = google.approve(started.headers.get("Location") ?? "", {
        sub: subject,
        email: subject + "@example.com",
      });
      const done = await app.request(back, { headers: { Cookie: cookies(started) } }, env);
      return cookies(done);
    },
  };
}

/** 応答が設定したCookieのうち、削除ではないもの。 */
export function cookies(response: Response) {
  return response.headers
    .getSetCookie()
    .filter((cookie) => !/Max-Age=0/u.test(cookie))
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}
