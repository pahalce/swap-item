import type { Digest, OwnerId } from "../shared/domain.ts";
import type { Identity, Login } from "./domain.ts";

export type AccountStore = {
  beginLogin: (login: Login & { state: Digest; now: number; expiresAt: number }) => Promise<void>;
  consumeLogin: (state: Digest, now: number) => Promise<Login | null>;
  findOrRegister: (identity: Identity, ownerIfNew: OwnerId, now: number) => Promise<OwnerId>;
  startSession: (session: {
    session: Digest;
    owner: OwnerId;
    now: number;
    expiresAt: number;
  }) => Promise<void>;
  sessionOwner: (session: Digest, now: number) => Promise<OwnerId | null>;
  endSession: (session: Digest) => Promise<void>;
  email: (owner: OwnerId) => Promise<string | null>;
};
