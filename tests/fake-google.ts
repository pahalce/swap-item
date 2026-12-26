export const googleEnv = { GOOGLE_CLIENT_ID: "client-id", GOOGLE_CLIENT_SECRET: "client-secret" };

type Claims = { iss: string; aud: string; sub: string; email: string; nonce: string; exp: number };
type Code = { claims: object; challenge: string; forged: boolean };

const base64url = (bytes: Uint8Array<ArrayBuffer>) =>
  bytes.toBase64({ alphabet: "base64url", omitPadding: true });
const encode = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));

async function generateKeys() {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  if (!("privateKey" in pair)) {
    throw new Error("Expected a key pair");
  }
  return pair;
}

/**
 * Googleのトークン発行と公開鍵の代わり。Workerは署名も検証するため、本物と同じ経路を通る。
 */
export async function fakeGoogle() {
  const codes = new Map<string, Code>();
  const [keys, stranger] = await Promise.all([generateKeys(), generateKeys()]);

  return {
    /** 利用者がGoogleでアカウントを選んだ後に、ブラウザが戻ってくるURL。 */
    approve(googleUrl: string, claims: Partial<Claims> = {}, { forged = false } = {}) {
      const asked = new URL(googleUrl).searchParams;
      const code = crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      codes.set(code, {
        challenge: asked.get("code_challenge") ?? "",
        forged,
        claims: {
          iss: "https://accounts.google.com",
          aud: googleEnv.GOOGLE_CLIENT_ID,
          sub: "google-user",
          email: "taro@example.com",
          nonce: asked.get("nonce"),
          iat: now,
          exp: now + 300,
          ...claims,
        },
      });
      const state = asked.get("state") ?? "";
      return asked.get("redirect_uri") + "?" + new URLSearchParams({ code, state }).toString();
    },

    /** WorkerからGoogleへの通信に答える。 */
    async fetch(url: string, body: string) {
      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
        return { status: 200, json: { keys: [Object.assign({ kid: "test", use: "sig" }, jwk)] } };
      }
      if (url !== "https://oauth2.googleapis.com/token") {
        throw new Error("Unexpected request to " + url);
      }
      const form = new URLSearchParams(body);
      const code = codes.get(form.get("code") ?? "");
      const verifier = new TextEncoder().encode(form.get("code_verifier") ?? "");
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", verifier)));
      if (!code || code.challenge !== challenge) {
        return { status: 400, json: { error: "invalid_grant" } };
      }
      const signed = encode({ alg: "RS256", kid: "test" }) + "." + encode(code.claims);
      const signature = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        (code.forged ? stranger : keys).privateKey,
        new TextEncoder().encode(signed),
      );
      const idToken = signed + "." + base64url(new Uint8Array(signature));
      return {
        status: 200,
        json: { access_token: "unused", token_type: "Bearer", id_token: idToken },
      };
    },
  };
}
