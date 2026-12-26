import {
  ClientSecretPost,
  authorizationCodeGrantRequest,
  calculatePKCECodeChallenge,
  getValidatedIdTokenClaims,
  processAuthorizationCodeResponse,
  validateApplicationLevelSignature,
  validateAuthResponse,
} from "oauth4webapi";
import { nullish, object, parse, safeParse, string } from "valibot";
import type { Identity, Login } from "../modules/account/domain.ts";

const google = {
  issuer: "https://accounts.google.com",
  authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  token_endpoint: "https://oauth2.googleapis.com/token",
  jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
};
export const callbackPath = "/login/callback";

const settings = object({ GOOGLE_CLIENT_ID: string(), GOOGLE_CLIENT_SECRET: string() });
type GoogleClient = { id: string; secret: string };
// Null until the deployment has its Google client (docs/deployment.md).
export function googleClient(env: object): GoogleClient | null {
  const { success, output } = safeParse(settings, env);
  return success ? { id: output.GOOGLE_CLIENT_ID, secret: output.GOOGLE_CLIENT_SECRET } : null;
}

type Attempt = Pick<Login, "nonce" | "verifier"> & { state: string };

export async function googleLoginUrl(client: GoogleClient, origin: string, login: Attempt) {
  const url = new URL(google.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: client.id,
    response_type: "code",
    scope: "openid email",
    redirect_uri: origin + callbackPath,
    state: login.state,
    nonce: login.nonce,
    code_challenge: await calculatePKCECodeChallenge(login.verifier),
    code_challenge_method: "S256",
    // Items belong to the account, so let the person see which one they use.
    prompt: "select_account",
  }).toString();
  return url.href;
}

// Throws unless Google vouches for this exact login attempt.
export async function googleIdentity(
  client: GoogleClient,
  callback: URL,
  login: Attempt,
): Promise<Identity> {
  const relyingParty = { client_id: client.id, id_token_signed_response_alg: "RS256" };
  const response = await authorizationCodeGrantRequest(
    google,
    relyingParty,
    ClientSecretPost(client.secret),
    validateAuthResponse(google, relyingParty, callback.searchParams, login.state),
    callback.origin + callbackPath,
    login.verifier,
  );
  const tokens = await processAuthorizationCodeResponse(google, relyingParty, response, {
    expectedNonce: login.nonce,
    requireIdToken: true,
  });
  await validateApplicationLevelSignature(google, response);
  const claims = parse(
    object({ sub: string(), email: nullish(string(), null) }),
    getValidatedIdTokenClaims(tokens),
  );
  return { subject: claims.sub, email: claims.email };
}
