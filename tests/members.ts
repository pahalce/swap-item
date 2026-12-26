import { ownerId } from "../src/modules/shared/domain.ts";
import { parse } from "valibot";
import type { setupTestD1 } from "./d1.ts";
import { googleEnv } from "./fake-google.ts";
import { setupGoogle } from "./google.ts";
import { oauthClient } from "./oauth.ts";

export function setupMembers(d1: ReturnType<typeof setupTestD1>) {
  const google = setupGoogle();
  const env = () => ({ DB: d1.db, PHOTOS: d1.photos, ...googleEnv });
  const ai = oauthClient(env);

  return {
    env,
    member: async (name: string = crypto.randomUUID()) => {
      const cookie = await google.signIn(env(), name);
      const owner = await d1.db
        .prepare("SELECT owner FROM accounts WHERE subject=?")
        .bind(name)
        .first("owner");
      return {
        owner: parse(ownerId, owner),
        cookie,
        token: (await ai.connect(cookie)).access_token,
      };
    },
  };
}
