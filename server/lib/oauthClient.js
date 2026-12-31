// The real calls to Google and Microsoft (spec B18, design 8.7a).
// Tests use a fake with the same two functions instead.
//
// openid-client reads each provider's settings, sends the PKCE check,
// and checks the ID token: its signature, who it is for, its time,
// the state and the nonce.

import * as client from "openid-client";
import { SCOPE } from "./oauth.js";

// Each provider's settings are read once, then kept.
const configs = new Map();
const configFor = (p) => {
  const key = `${p.name}:${p.clientId}`;
  if (!configs.has(key)) {
    const loading = client.discovery(new URL(p.issuer), p.clientId, p.clientSecret).catch((err) => {
      configs.delete(key); // try again next time
      throw err;
    });
    configs.set(key, loading);
  }
  return configs.get(key);
};

export const realOidc = {
  // The provider's sign-in page address.
  authorizationUrl: async (p, flow) => {
    const config = await configFor(p);
    const url = client.buildAuthorizationUrl(config, {
      redirect_uri: p.redirectUri,
      scope: SCOPE,
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: await client.calculatePKCECodeChallenge(flow.verifier),
      code_challenge_method: "S256",
      // Let the person choose, if they have more than one account.
      prompt: "select_account",
    });
    return url.href;
  },

  // Trades the code from the return trip for a checked ID token.
  // Returns the token's claims (who the person is).
  exchange: async (p, currentUrl, flow) => {
    const config = await configFor(p);
    const tokens = await client.authorizationCodeGrant(config, currentUrl, {
      pkceCodeVerifier: flow.verifier,
      expectedState: flow.state,
      expectedNonce: flow.nonce,
      idTokenExpected: true,
    });
    return tokens.claims();
  },
};
