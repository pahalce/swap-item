import type { Digest, OwnerId } from "../shared/domain.ts";
import { loginLifetimeMs, sessionLifetimeMs } from "./domain.ts";
import type { Identity, ReturnPath } from "./domain.ts";
import type { AccountStore } from "./ports.ts";

export function accountActions(
  store: AccountStore,
  hash: (text: string) => Promise<Digest>,
  generateKey: () => string,
  generateId: () => OwnerId,
  now: () => number,
) {
  return {
    async beginLogin(returnTo: ReturnPath) {
      const login = { nonce: generateKey(), verifier: generateKey(), returnTo };
      const state = generateKey();
      await store.beginLogin({
        ...login,
        state: await hash(state),
        now: now(),
        expiresAt: now() + loginLifetimeMs,
      });
      return { ...login, state };
    },
    finishLogin: async (state: string) => store.consumeLogin(await hash(state), now()),
    async signIn(identity: Identity) {
      const owner = await store.findOrRegister(identity, generateId(), now());
      const session = generateKey();
      await store.startSession({
        session: await hash(session),
        owner,
        now: now(),
        expiresAt: now() + sessionLifetimeMs,
      });
      return session;
    },
    sessionOwner: async (session: string) => store.sessionOwner(await hash(session), now()),
    signOut: async (session: string) => store.endSession(await hash(session)),
    email: (owner: OwnerId) => store.email(owner),
  };
}
