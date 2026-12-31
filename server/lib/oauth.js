// Sign in with Google or Microsoft (spec B18, design 8.7a).
//
// Our own server does the sign-in, not Supabase. After it, the person
// gets our normal login token, so roles and the auto logout stay the same.
//
// This file holds the rules and needs no network, so it is easy to test.
// The calls to Google and Microsoft live in lib/oauthClient.js.

import crypto from "node:crypto";
import validator from "validator";

// The providers we know. A provider is turned on only when both its keys
// are set in .env.
export const PROVIDERS = {
  google: {
    issuer: "https://accounts.google.com",
    idKey: "GOOGLE_CLIENT_ID",
    secretKey: "GOOGLE_CLIENT_SECRET",
  },
  microsoft: {
    // "common": personal accounts (Outlook, Hotmail) and work or school
    // accounts.
    issuer: "https://login.microsoftonline.com/common/v2.0",
    idKey: "MICROSOFT_CLIENT_ID",
    secretKey: "MICROSOFT_CLIENT_SECRET",
  },
};

// We ask only for who the person is: an id, their name and email.
export const SCOPE = "openid email profile";

// Microsoft's fixed tenant id for all personal accounts.
export const MICROSOFT_PERSONAL_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";

// The sign-in trip must finish within 10 minutes.
export const FLOW_MINUTES = 10;
// The one-time code from the server to the website lives 60 seconds.
export const CODE_SECONDS = 60;

// The only reasons the website is told. Never a provider message.
export const FAIL_REASONS = ["cancelled", "email-not-checked", "admin", "error"];

export class OAuthError extends Error {
  constructor(reason) {
    const known = FAIL_REASONS.includes(reason) ? reason : "error";
    super(`Sign-in failed: ${known}`);
    this.reason = known;
  }
}

const trimSlash = (url) => String(url).replace(/\/+$/, "");

// Reads the settings from .env. Turned-off providers are left out.
export const readOAuthSettings = (env = process.env) => {
  const apiUrl = trimSlash(env.PUBLIC_API_URL?.trim() || `http://localhost:${env.PORT || 8080}`);
  const frontendUrl = trimSlash(env.FRONTEND_URL?.trim() || "http://localhost:3000");
  const providers = {};
  for (const [name, p] of Object.entries(PROVIDERS)) {
    const clientId = env[p.idKey]?.trim();
    const clientSecret = env[p.secretKey]?.trim();
    if (clientId && clientSecret) {
      providers[name] = {
        name,
        issuer: p.issuer,
        clientId,
        clientSecret,
        redirectUri: `${apiUrl}/api/v1/auth/oauth/${name}/callback`,
      };
    }
  }
  return { apiUrl, frontendUrl, providers, secureCookie: apiUrl.startsWith("https://") };
};

// A random value for state, nonce and the PKCE secret.
export const randomToken = () => crypto.randomBytes(32).toString("base64url");

// ---- The short cookie that remembers the trip (state, nonce, PKCE) ----

export const FLOW_COOKIE = "sh_oauth";
const COOKIE_PATH = "/api/v1/auth/oauth";

const signFlow = (body, secret) =>
  crypto.createHmac("sha256", `oauth-flow:${secret}`).update(body).digest("base64url");

// Packs the trip into a signed text, so nobody can change it.
export const packFlow = (flow, secret, now = new Date()) => {
  if (!secret) throw new Error("JWT_SECRET is needed to sign the sign-in cookie.");
  const body = Buffer.from(
    JSON.stringify({ ...flow, exp: now.getTime() + FLOW_MINUTES * 60 * 1000 })
  ).toString("base64url");
  return `${body}.${signFlow(body, secret)}`;
};

// Reads the trip back. Null if it was changed, broken or too old.
export const unpackFlow = (value, secret, now = new Date()) => {
  if (typeof value !== "string" || !secret) return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const want = Buffer.from(signFlow(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try {
    const flow = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return typeof flow?.exp === "number" && flow.exp > now.getTime() ? flow : null;
  } catch {
    return null;
  }
};

// One cookie value from the Cookie header.
export const readCookie = (header, name) => {
  if (typeof header !== "string") return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
};

// The Set-Cookie text. httpOnly: page scripts cannot read it.
// SameSite=Lax: it still comes back on the provider's return trip.
export const flowCookie = (value, { secure, maxAgeSeconds }) =>
  `${FLOW_COOKIE}=${value}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}` +
  (secure ? "; Secure" : "");

// ---- Who the person is ----

const cleanName = (name, email) => {
  const n = typeof name === "string" ? name.trim().slice(0, 100) : "";
  return n || email.split("@")[0];
};

const isTrue = (v) => v === true || v === "true" || v === 1 || v === "1";

// Reads the checked answer from the provider (the ID token's claims).
// Throws OAuthError("email-not-checked") unless the provider says it
// checked the email.
export const readIdentity = (provider, claims) => {
  const c = claims ?? {};
  let subject;
  let checked;
  if (provider === "google") {
    subject = c.sub;
    checked = c.email_verified === true;
  } else if (provider === "microsoft") {
    // "oid" is fixed per person inside one tenant (company), so the pair
    // is fixed everywhere. A personal account is always checked. A work
    // account is checked only if the company owns the email's domain
    // (the optional "xms_edov" claim).
    subject = c.tid && c.oid ? `${c.tid}:${c.oid}` : null;
    checked = c.tid === MICROSOFT_PERSONAL_TENANT || isTrue(c.xms_edov);
  } else {
    throw new OAuthError("error");
  }
  if (typeof subject !== "string" || !subject) throw new OAuthError("error");
  if (!checked || typeof c.email !== "string" || !validator.isEmail(c.email)) {
    throw new OAuthError("email-not-checked");
  }
  const email = c.email.trim().toLowerCase();
  return { subject, email, name: cleanName(c.name, email) };
};

// The audit role of a user.
export const roleOf = (user) => (user.isAdmin ? "admin" : user.isDoctor ? "doctor" : "patient");

// Finds the user for this Google or Microsoft account, or makes one.
//   1. A remembered link: that user.
//   2. The same email: that user, and the link is remembered.
//   3. Nobody: a new patient with no password.
// The admin is always refused (spec B18, item 5).
export const findOrCreateUser = async ({ db, provider, identity }, retried = false) => {
  try {
    const link = await db.oAuthAccount.findUnique({
      where: { provider_subject: { provider, subject: identity.subject } },
      include: { user: true },
    });
    if (link) {
      if (link.user.isAdmin) throw new OAuthError("admin");
      return { user: link.user, created: false };
    }

    // Old accounts keep the email as it was typed, so match any case.
    const matches = await db.user.findMany({
      where: { email: { equals: identity.email, mode: "insensitive" } },
      take: 2,
    });
    // Two accounts that differ only in case: we cannot tell which one.
    if (matches.length > 1) throw new OAuthError("error");
    let user = matches[0] ?? null;
    if (user?.isAdmin) throw new OAuthError("admin");

    const created = !user;
    if (!user) {
      user = await db.user.create({
        data: { name: identity.name, email: identity.email, password: null },
      });
    }
    await db.oAuthAccount.create({
      data: { userId: user.id, provider, subject: identity.subject },
    });
    return { user, created };
  } catch (err) {
    // Two sign-ins at the same moment: the other one saved first.
    // Try once more, and it will be found.
    if (err?.code === "P2002" && !retried) {
      return findOrCreateUser({ db, provider, identity }, true);
    }
    throw err;
  }
};

// ---- The one-time code from the server to the website ----

const hashCode = (code) => crypto.createHash("sha256").update(code).digest("hex");
const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// Makes a code. Only its hash is saved.
export const makeLoginCode = async (db, userId, now = new Date()) => {
  // Old codes are no use to anyone. Clear them now and then.
  await db.loginCode.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } });
  const code = randomToken();
  await db.loginCode.create({
    data: { codeHash: hashCode(code), userId, expiresAt: new Date(now.getTime() + CODE_SECONDS * 1000) },
  });
  return code;
};

// Uses a code. Returns the user id, or null if it is wrong, used or old.
// The update only matches an unused, fresh code, so a code works once,
// even if two requests come at the same moment.
export const useLoginCode = async (db, code, now = new Date()) => {
  if (typeof code !== "string" || !CODE_PATTERN.test(code)) return null;
  const codeHash = hashCode(code);
  const { count } = await db.loginCode.updateMany({
    where: { codeHash, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (count !== 1) return null;
  const row = await db.loginCode.findUnique({ where: { codeHash }, select: { userId: true } });
  return row?.userId ?? null;
};
