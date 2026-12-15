import {
  ClientSecretPost,
  authorizationCodeGrantRequest,
  calculatePKCECodeChallenge,
  getValidatedIdTokenClaims,
  processAuthorizationCodeResponse,
  validateApplicationLevelSignature,
  validateAuthResponse,
} from "oauth4webapi";
import type { LoginFlow } from "../adapters/outbound/d1/identity.ts";

const google = {
  issuer: "https://accounts.google.com",
  authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  token_endpoint: "https://oauth2.googleapis.com/token",
  jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
};
export type GoogleConfig = {
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  AUTH_ORIGIN: string;
};
const callback = (env: GoogleConfig) => env.AUTH_ORIGIN + "/items/auth/callback";

export async function googleLogin(
  env: GoogleConfig,
  flow: Pick<LoginFlow, "state" | "nonce" | "verifier">,
) {
  const url = new URL(google.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    response_type: "code",
    scope: "openid",
    redirect_uri: callback(env),
    state: flow.state,
    nonce: flow.nonce,
    code_challenge_method: "S256",
    code_challenge: await calculatePKCECodeChallenge(flow.verifier),
  }).toString();
  return url.href;
}

export async function googleSubject(env: GoogleConfig, url: URL, flow: LoginFlow) {
  const client = { client_id: env.GOOGLE_CLIENT_ID, id_token_signed_response_alg: "RS256" };
  const parameters = validateAuthResponse(google, client, url.searchParams, flow.state);
  const response = await authorizationCodeGrantRequest(
    google,
    client,
    ClientSecretPost(env.GOOGLE_CLIENT_SECRET),
    parameters,
    callback(env),
    flow.verifier,
  );
  const tokens = await processAuthorizationCodeResponse(google, client, response, {
    expectedNonce: flow.nonce,
    requireIdToken: true,
  });
  await validateApplicationLevelSignature(google, response);
  return getValidatedIdTokenClaims(tokens)?.sub;
}
