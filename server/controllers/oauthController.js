// Sign in with Google or Microsoft: the routes (spec B18, design 8.7a, 9.1a).
//
//   GET  /auth/oauth/providers            which buttons to show
//   GET  /auth/oauth/:provider/start      off to Google or Microsoft
//   GET  /auth/oauth/:provider/callback   back from them
//   POST /auth/oauth/exchange             one-time code -> login token
//
// makeOAuthHandlers takes its helpers as arguments, so tests can pass
// a fake database and a fake provider.

import prisma from "../lib/db.js";
import { writeAudit } from "../lib/audit.js";
import { signSessionToken, sessionInfo } from "../lib/session.js";
import { realOidc } from "../lib/oauthClient.js";
import {
  readOAuthSettings,
  randomToken,
  packFlow,
  unpackFlow,
  readCookie,
  flowCookie,
  FLOW_COOKIE,
  FLOW_MINUTES,
  readIdentity,
  findOrCreateUser,
  makeLoginCode,
  useLoginCode,
  roleOf,
  OAuthError,
} from "../lib/oauth.js";

export const makeOAuthHandlers = ({
  db = prisma,
  oidc = realOidc,
  settings = () => readOAuthSettings(),
  secret = () => process.env.JWT_SECRET,
  audit = writeAudit,
  clock = () => new Date(),
  signToken = (userId) => signSessionToken(userId),
  log = console,
} = {}) => {
  const failUrl = (s, reason) => `${s.frontendUrl}/login?oauth=failed&reason=${encodeURIComponent(reason)}`;

  // A failed audit write must not hide the real answer, but is logged.
  const safeAudit = async (entry) => {
    try {
      await audit(entry);
    } catch (err) {
      log.error(`Audit write failed (user.oauth_login): ${err.message}`);
    }
  };

  // Which providers are turned on. The website shows only these buttons.
  const providers = (req, res) =>
    res.status(200).json({ success: true, providers: Object.keys(settings().providers) });

  const start = async (req, res) => {
    const s = settings();
    const p = s.providers[req.params.provider];
    if (!p) {
      return res.status(404).json({ success: false, message: "This sign-in is not turned on." });
    }
    try {
      const flow = { provider: p.name, state: randomToken(), nonce: randomToken(), verifier: randomToken() };
      const url = await oidc.authorizationUrl(p, flow);
      res.setHeader(
        "Set-Cookie",
        flowCookie(packFlow(flow, secret(), clock()), { secure: s.secureCookie, maxAgeSeconds: FLOW_MINUTES * 60 })
      );
      return res.redirect(302, url);
    } catch (err) {
      log.error(`Sign-in start failed (${p.name}): ${err.message}`);
      return res.redirect(302, failUrl(s, "error"));
    }
  };

  const callback = async (req, res) => {
    const s = settings();
    const p = s.providers[req.params.provider];
    // The trip is over either way: remove the cookie.
    res.setHeader("Set-Cookie", flowCookie("", { secure: s.secureCookie, maxAgeSeconds: 0 }));
    if (!p) return res.redirect(302, failUrl(s, "error"));

    try {
      // The person said no, or the provider sent an error.
      if (req.query.error) {
        throw new OAuthError(req.query.error === "access_denied" ? "cancelled" : "error");
      }
      // The trip must be ours: same provider, same state.
      const flow = unpackFlow(readCookie(req.headers.cookie, FLOW_COOKIE), secret(), clock());
      if (!flow || flow.provider !== p.name || typeof req.query.state !== "string" || req.query.state !== flow.state) {
        throw new OAuthError("error");
      }

      const claims = await oidc.exchange(p, new URL(req.originalUrl, s.apiUrl), flow);
      const identity = readIdentity(p.name, claims);
      const { user, created } = await findOrCreateUser({ db, provider: p.name, identity });
      const code = await makeLoginCode(db, user.id, clock());

      await safeAudit({
        actorId: user.id,
        actorRole: roleOf(user),
        action: created ? "user.oauth_register" : "user.oauth_login",
        targetType: "User",
        targetId: user.id,
        provider: p.name,
      });
      return res.redirect(302, `${s.frontendUrl}/oauth/done?code=${code}`);
    } catch (err) {
      const reason = err instanceof OAuthError ? err.reason : "error";
      if (!(err instanceof OAuthError)) log.error(`Sign-in failed (${p.name}): ${err.message}`);
      await safeAudit({ actorRole: "system", action: "user.oauth_login", provider: p.name, outcome: "error" });
      return res.redirect(302, failUrl(s, reason));
    }
  };

  // The website trades the one-time code for the normal login token.
  const exchange = async (req, res) => {
    try {
      const userId = await useLoginCode(db, req.body?.code, clock());
      const user = userId
        ? await db.user.findUnique({ where: { id: userId }, select: { id: true, isAdmin: true } })
        : null;
      if (!user || user.isAdmin) {
        return res.status(400).json({ success: false, message: "This sign-in has expired. Please try again." });
      }
      return res.status(200).json({ success: true, token: signToken(user.id), ...sessionInfo() });
    } catch (err) {
      log.error(`Sign-in code exchange failed: ${err.message}`);
      return res.status(500).json({ success: false, message: "Internal Server Error!" });
    }
  };

  return { providers, start, callback, exchange };
};

const handlers = makeOAuthHandlers();
export const getOAuthProviders = handlers.providers;
export const startOAuth = handlers.start;
export const oauthCallback = handlers.callback;
export const exchangeOAuthCode = handlers.exchange;
