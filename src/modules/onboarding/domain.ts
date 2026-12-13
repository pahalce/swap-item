import { pipe, regex, string } from "valibot";

// Invitation links and connection keys are both 256-bit random values in hex.
export const secret = pipe(string(), regex(/^[a-f0-9]{64}$/u));

// An unopened invitation link stops working after this long.
export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
