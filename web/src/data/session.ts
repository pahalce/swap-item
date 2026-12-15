import { parse } from "valibot";
import { sessionState, webPaths } from "../../../src/adapters/inbound/web.ts";
import type { Http } from "@/shared/infrastructure/http.ts";
import { err, ok } from "@/shared/lib/result.ts";
import type { Result } from "@/shared/lib/result.ts";

export type SessionApi = ReturnType<typeof sessionApi>;

export function sessionApi(http: Http) {
  return {
    async signedIn(): Promise<boolean> {
      const response = await http(webPaths.session, { headers: { accept: "application/json" } });
      if (!response.ok) {
        throw new Error(`GET ${webPaths.session} responded ${response.status}`);
      }
      return parse(sessionState, await response.json()).signedIn;
    },
    // The key never leaves this request: the Worker answers with an HttpOnly cookie.
    async login(key: string): Promise<Result<null, "rejected">> {
      const response = await http(webPaths.login, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key }),
      });
      if (response.status === 401) {
        return err("rejected");
      }
      if (!response.ok) {
        throw new Error(`POST ${webPaths.login} responded ${response.status}`);
      }
      return ok(null);
    },
    async logout(): Promise<void> {
      const response = await http(webPaths.logout, { method: "POST" });
      if (!response.ok) {
        throw new Error(`POST ${webPaths.logout} responded ${response.status}`);
      }
    },
  };
}
