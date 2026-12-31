// Sign in with Google or Microsoft (T36, spec B18, design 8.7a).
// A fake database and a fake provider: no real Google or Microsoft call.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readOAuthSettings,
  packFlow,
  unpackFlow,
  readCookie,
  readIdentity,
  findOrCreateUser,
  makeLoginCode,
  useLoginCode,
  OAuthError,
  MICROSOFT_PERSONAL_TENANT,
  FLOW_COOKIE,
  CODE_SECONDS,
} from "../lib/oauth.js";
import { makeOAuthHandlers } from "../controllers/oauthController.js";

const SECRET = "test-secret";
const NOW = new Date("2027-01-13T10:00:00Z");
const later = (seconds) => new Date(NOW.getTime() + seconds * 1000);

const ENV = {
  GOOGLE_CLIENT_ID: "g-id",
  GOOGLE_CLIENT_SECRET: "g-secret",
  MICROSOFT_CLIENT_ID: "m-id",
  MICROSOFT_CLIENT_SECRET: "m-secret",
  PUBLIC_API_URL: "https://api.example.com/",
  FRONTEND_URL: "https://app.example.com",
};

// ---- A small fake database, kept in memory ----
let nextId = 1;
const fakeDb = ({ users = [] } = {}) => {
  const state = { users: users.map((u) => ({ isAdmin: false, isDoctor: false, password: "hash", ...u })), links: [], codes: [] };
  const matchCode = (c, where) =>
    c.codeHash === where.codeHash &&
    (!("usedAt" in where) || c.usedAt === where.usedAt) &&
    (!where.expiresAt?.gt || c.expiresAt > where.expiresAt.gt);
  const db = {
    state,
    oAuthAccount: {
      findUnique: async ({ where: { provider_subject: k } }) => {
        const link = state.links.find((l) => l.provider === k.provider && l.subject === k.subject);
        return link ? { ...link, user: state.users.find((u) => u.id === link.userId) } : null;
      },
      create: async ({ data }) => {
        if (state.links.some((l) => l.provider === data.provider && l.subject === data.subject)) {
          throw Object.assign(new Error("unique"), { code: "P2002" });
        }
        state.links.push({ id: `l${nextId++}`, ...data });
        return data;
      },
    },
    user: {
      findMany: async ({ where }) =>
        state.users.filter((u) => u.email.toLowerCase() === where.email.equals.toLowerCase()),
      findUnique: async ({ where }) => state.users.find((u) => u.id === where.id) ?? null,
      create: async ({ data }) => {
        const user = { id: `u${nextId++}`, isAdmin: false, isDoctor: false, ...data };
        state.users.push(user);
        return user;
      },
    },
    loginCode: {
      deleteMany: async () => ({ count: 0 }),
      create: async ({ data }) => state.codes.push({ usedAt: null, ...data }),
      updateMany: async ({ where, data }) => {
        const rows = state.codes.filter((c) => matchCode(c, where));
        rows.forEach((c) => Object.assign(c, data));
        return { count: rows.length };
      },
      findUnique: async ({ where }) => state.codes.find((c) => c.codeHash === where.codeHash) ?? null,
    },
  };
  return db;
};

const googleClaims = (extra = {}) => ({ sub: "g-123", email: "Pat@Example.com", email_verified: true, name: "Pat Lee", ...extra });

// ---- Settings ----
test("a provider is on only when both its keys are set", () => {
  const s = readOAuthSettings({ GOOGLE_CLIENT_ID: "g-id", MICROSOFT_CLIENT_ID: "m-id" , GOOGLE_CLIENT_SECRET: "x" });
  assert.deepEqual(Object.keys(s.providers), ["google"]);
  assert.deepEqual(Object.keys(readOAuthSettings({}).providers), []);
});

test("the return address comes from PUBLIC_API_URL, and https makes the cookie Secure", () => {
  const s = readOAuthSettings(ENV);
  assert.equal(s.providers.microsoft.redirectUri, "https://api.example.com/api/v1/auth/oauth/microsoft/callback");
  assert.equal(s.secureCookie, true);
  const local = readOAuthSettings({ ...ENV, PUBLIC_API_URL: "", PORT: "9000" });
  assert.equal(local.apiUrl, "http://localhost:9000");
  assert.equal(local.secureCookie, false);
});

// ---- The signed trip cookie ----
test("the trip cookie reads back, but not if changed, signed with another key, or old", () => {
  const value = packFlow({ provider: "google", state: "s" }, SECRET, NOW);
  assert.equal(unpackFlow(value, SECRET, NOW).state, "s");
  assert.equal(unpackFlow(value, "other", NOW), null);
  assert.equal(unpackFlow(value, SECRET, later(11 * 60)), null, "after 10 minutes");
  const [body, sig] = value.split(".");
  const changed = Buffer.from(JSON.stringify({ provider: "google", state: "evil", exp: NOW.getTime() + 60000 })).toString("base64url");
  assert.equal(unpackFlow(`${changed}.${sig}`, SECRET, NOW), null);
  assert.equal(unpackFlow(body, SECRET, NOW), null);
  assert.equal(unpackFlow(undefined, SECRET, NOW), null);
});

test("one cookie is read from the Cookie header", () => {
  assert.equal(readCookie("a=1; sh_oauth=x.y; b=2", FLOW_COOKIE), "x.y");
  assert.equal(readCookie("a=1", FLOW_COOKIE), null);
  assert.equal(readCookie(undefined, FLOW_COOKIE), null);
});

// ---- Only a checked email ----
test("Google: a checked email is read, in small letters", () => {
  assert.deepEqual(readIdentity("google", googleClaims()), { subject: "g-123", email: "pat@example.com", name: "Pat Lee" });
});

test("Google: an unchecked or missing email is refused", () => {
  for (const claims of [googleClaims({ email_verified: false }), googleClaims({ email_verified: "true" }), googleClaims({ email: undefined })]) {
    assert.throws(() => readIdentity("google", claims), (e) => e instanceof OAuthError && e.reason === "email-not-checked");
  }
});

test("Microsoft: a personal account is checked; a work account only with xms_edov", () => {
  const base = { oid: "o-1", email: "pat@outlook.com", name: "Pat" };
  assert.equal(readIdentity("microsoft", { ...base, tid: MICROSOFT_PERSONAL_TENANT }).subject, `${MICROSOFT_PERSONAL_TENANT}:o-1`);
  assert.equal(readIdentity("microsoft", { ...base, tid: "work-tenant", xms_edov: true }).email, "pat@outlook.com");
  assert.equal(readIdentity("microsoft", { ...base, tid: "work-tenant", xms_edov: "1" }).email, "pat@outlook.com");
  assert.throws(() => readIdentity("microsoft", { ...base, tid: "work-tenant" }), (e) => e.reason === "email-not-checked");
  assert.throws(() => readIdentity("microsoft", { ...base, tid: "work-tenant", xms_edov: false }), (e) => e.reason === "email-not-checked");
});

test("no name: the first part of the email is used", () => {
  assert.equal(readIdentity("google", googleClaims({ name: "  " })).name, "pat");
});

// ---- Who gets in ----
test("a new email makes a new patient with no password, and remembers the link", async () => {
  const db = fakeDb();
  const { user, created } = await findOrCreateUser({ db, provider: "google", identity: readIdentity("google", googleClaims()) });
  assert.equal(created, true);
  assert.equal(user.password, null);
  assert.equal(user.isDoctor, false);
  assert.equal(user.isAdmin, false);
  assert.equal(db.state.links.length, 1);
});

test("a known email signs in to that account, any case, and links it", async () => {
  const db = fakeDb({ users: [{ id: "doc", email: "pat@EXAMPLE.com", isDoctor: true }] });
  const { user, created } = await findOrCreateUser({ db, provider: "google", identity: readIdentity("google", googleClaims()) });
  assert.equal(created, false);
  assert.equal(user.id, "doc");
  assert.equal(db.state.users.length, 1);
  // Next time the link is used, even if the email changed.
  const again = await findOrCreateUser({ db, provider: "google", identity: { subject: "g-123", email: "new@example.com", name: "x" } });
  assert.equal(again.user.id, "doc");
});

test("the admin is refused, by email and by an old link", async () => {
  const db = fakeDb({ users: [{ id: "boss", email: "pat@example.com", isAdmin: true }] });
  await assert.rejects(findOrCreateUser({ db, provider: "google", identity: readIdentity("google", googleClaims()) }), (e) => e.reason === "admin");
  db.state.links.push({ provider: "google", subject: "g-9", userId: "boss" });
  await assert.rejects(findOrCreateUser({ db, provider: "google", identity: { subject: "g-9", email: "x@example.com", name: "x" } }), (e) => e.reason === "admin");
});

test("two sign-ins at the same moment: the second finds the first one's link", async () => {
  const db = fakeDb();
  const identity = readIdentity("google", googleClaims());
  const realCreate = db.oAuthAccount.create;
  let first = true;
  db.oAuthAccount.create = async (args) => {
    if (first) {
      first = false;
      await realCreate(args); // the other request saves first
      throw Object.assign(new Error("unique"), { code: "P2002" });
    }
    return realCreate(args);
  };
  const { user } = await findOrCreateUser({ db, provider: "google", identity });
  assert.equal(user.email, "pat@example.com");
});

// ---- The one-time code ----
test("a login code works once", async () => {
  const db = fakeDb();
  const code = await makeLoginCode(db, "u-1", NOW);
  assert.ok(!db.state.codes.some((c) => c.codeHash === code), "only the hash is saved");
  assert.equal(await useLoginCode(db, code, NOW), "u-1");
  assert.equal(await useLoginCode(db, code, NOW), null);
});

test("a login code does not work after 60 seconds, and a wrong one never", async () => {
  const db = fakeDb();
  const code = await makeLoginCode(db, "u-1", NOW);
  assert.equal(await useLoginCode(db, code, later(CODE_SECONDS + 1)), null);
  assert.equal(await useLoginCode(db, "x".repeat(43), NOW), null);
  assert.equal(await useLoginCode(db, { $ne: null }, NOW), null);
});

// ---- The routes, with a fake provider ----
const fakeRes = () => {
  const res = { headers: {}, statusCode: 200 };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.redirect = (code, url) => { res.statusCode = code; res.location = url; return res; };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};

const setup = ({ claims = googleClaims(), users } = {}) => {
  const db = fakeDb({ users });
  const audits = [];
  const oidc = {
    authorizationUrl: async (p, flow) => `https://accounts.example/auth?state=${flow.state}`,
    exchange: async (p, url, flow) => {
      assert.equal(url.searchParams.get("state"), flow.state);
      return claims;
    },
  };
  const h = makeOAuthHandlers({
    db,
    oidc,
    settings: () => readOAuthSettings(ENV),
    secret: () => SECRET,
    audit: async (e) => audits.push(e),
    clock: () => NOW,
    signToken: (id) => `token-for-${id}`,
    log: { error: () => {} },
  });
  return { db, audits, h };
};

// Start, then come back with the cookie and the state, like a browser.
const roundTrip = async (h, { provider = "google", tamperState = false, query = {} } = {}) => {
  const startRes = fakeRes();
  await h.start({ params: { provider } }, startRes);
  const cookie = startRes.headers["Set-Cookie"].split(";")[0];
  const state = new URL(startRes.location).searchParams.get("state");
  const q = { code: "provider-code", state: tamperState ? "other" : state, ...query };
  const back = fakeRes();
  await h.callback(
    { params: { provider }, query: q, headers: { cookie }, originalUrl: `/api/v1/auth/oauth/${provider}/callback?${new URLSearchParams(q)}` },
    back
  );
  return { startRes, back };
};

test("start sends the person to the provider with an httpOnly, Secure cookie", async () => {
  const { h } = setup();
  const { startRes } = await roundTrip(h);
  assert.equal(startRes.statusCode, 302);
  assert.match(startRes.headers["Set-Cookie"], /HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
});

test("a turned-off provider says so", async () => {
  const { h } = setup();
  const res = fakeRes();
  await h.start({ params: { provider: "apple" } }, res);
  assert.equal(res.statusCode, 404);
  const list = fakeRes();
  h.providers({}, list);
  assert.deepEqual(list.body.providers, ["google", "microsoft"]);
});

test("the full trip: a code for the website, then the normal login token", async () => {
  const { h, audits, db } = setup();
  const { back } = await roundTrip(h);
  assert.equal(back.statusCode, 302);
  const url = new URL(back.location);
  assert.equal(url.origin + url.pathname, "https://app.example.com/oauth/done");
  assert.match(back.headers["Set-Cookie"], /^sh_oauth=; .*Max-Age=0/, "the cookie is removed");
  assert.equal(audits[0].action, "user.oauth_register");
  assert.equal(audits[0].actorRole, "patient");
  assert.equal(audits[0].provider, "google");

  const res = fakeRes();
  await h.exchange({ body: { code: url.searchParams.get("code") } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.token, `token-for-${db.state.users[0].id}`);
  assert.ok(res.body.idleMinutes, "same session info as a password login");

  const again = fakeRes();
  await h.exchange({ body: { code: url.searchParams.get("code") } }, again);
  assert.equal(again.statusCode, 400, "the code works once");
});

test("a bad state is refused, and no account is made", async () => {
  const { h, db, audits } = setup();
  const { back } = await roundTrip(h, { tamperState: true });
  assert.match(back.location, /\/login\?oauth=failed&reason=error$/);
  assert.equal(db.state.users.length, 0);
  assert.equal(audits[0].outcome, "error");
});

test("no cookie (a trip we did not start) is refused", async () => {
  const { h, db } = setup();
  const back = fakeRes();
  await h.callback({ params: { provider: "google" }, query: { code: "c", state: "s" }, headers: {}, originalUrl: "/x?code=c&state=s" }, back);
  assert.match(back.location, /reason=error$/);
  assert.equal(db.state.users.length, 0);
});

test("a cookie from another provider is refused", async () => {
  const { h } = setup();
  const startRes = fakeRes();
  await h.start({ params: { provider: "google" } }, startRes);
  const cookie = startRes.headers["Set-Cookie"].split(";")[0];
  const state = new URL(startRes.location).searchParams.get("state");
  const back = fakeRes();
  await h.callback({ params: { provider: "microsoft" }, query: { code: "c", state }, headers: { cookie }, originalUrl: `/x?code=c&state=${state}` }, back);
  assert.match(back.location, /reason=error$/);
});

test("the person said no: reason cancelled", async () => {
  const { h } = setup();
  const { back } = await roundTrip(h, { query: { error: "access_denied" } });
  assert.match(back.location, /reason=cancelled$/);
});

test("an unchecked email: reason email-not-checked, no account", async () => {
  const { h, db } = setup({ claims: googleClaims({ email_verified: false }) });
  const { back } = await roundTrip(h);
  assert.match(back.location, /reason=email-not-checked$/);
  assert.equal(db.state.users.length, 0);
});

test("the admin: reason admin", async () => {
  const { h } = setup({ users: [{ id: "boss", email: "pat@example.com", isAdmin: true }] });
  const { back } = await roundTrip(h);
  assert.match(back.location, /reason=admin$/);
});

test("a provider error never reaches the website", async () => {
  const broken = makeOAuthHandlers({
    db: fakeDb(),
    oidc: { authorizationUrl: async () => "https://x.example/?state=s", exchange: async () => { throw new Error("secret provider detail"); } },
    settings: () => readOAuthSettings(ENV),
    secret: () => SECRET,
    audit: async () => {},
    clock: () => NOW,
    log: { error: () => {} },
  });
  const { back } = await roundTrip(broken);
  assert.match(back.location, /reason=error$/);
  assert.doesNotMatch(back.location, /secret/);
});
