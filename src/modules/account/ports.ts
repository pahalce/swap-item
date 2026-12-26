import type { Digest, OwnerId } from "../shared/domain.ts";
import type { Identity, Login } from "./domain.ts";

export type AccountStore = {
  beginLogin: (login: Login & { state: Digest; now: number; expiresAt: number }) => Promise<void>;
  // Consumes the login: null when it is unknown, expired or already used.
  finishLogin: (state: Digest, now: number) => Promise<Login | null>;
  // The owner of this identity. `newOwner` is used only the first time it signs in.
  register: (identity: Identity, newOwner: OwnerId, now: number) => Promise<OwnerId>;
  startSession: (session: {
    session: Digest;
    owner: OwnerId;
    now: number;
    expiresAt: number;
  }) => Promise<void>;
  // Null when the session is unknown or expired.
  sessionOwner: (session: Digest, now: number) => Promise<OwnerId | null>;
  endSession: (session: Digest) => Promise<void>;
  email: (owner: OwnerId) => Promise<string | null>;
};
