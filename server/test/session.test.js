import { test } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { readSessionSettings, signSessionToken, sessionInfo } from "../lib/session.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

// Log out after no activity (spec B13, item 2, task T30).
const SECRET = "test-secret";
const USER = "11111111-1111-4111-8111-111111111111";

test("defaults: a token lasts 30 minutes, idle log-out after 15", () => {
  assert.deepEqual(readSessionSettings({}), { tokenMinutes: 30, idleMinutes: 15 });
  assert.deepEqual(sessionInfo(readSessionSettings({})), { idleMinutes: 15, tokenMinutes: 30 });
});

test("the two times can be changed in .env, within limits", () => {
  assert.deepEqual(readSessionSettings({ SESSION_TOKEN_MINUTES: "60", SESSION_IDLE_MINUTES: "20" }), { tokenMinutes: 60, idleMinutes: 20 });
  // Broken or out-of-range values fall back to the defaults.
  assert.deepEqual(readSessionSettings({ SESSION_TOKEN_MINUTES: "abc", SESSION_IDLE_MINUTES: "0" }), { tokenMinutes: 30, idleMinutes: 15 });
  assert.deepEqual(readSessionSettings({ SESSION_TOKEN_MINUTES: "9999" }).tokenMinutes, 30);
  // Idle time is never longer than a token lasts.
  assert.deepEqual(readSessionSettings({ SESSION_TOKEN_MINUTES: "10", SESSION_IDLE_MINUTES: "60" }), { tokenMinutes: 10, idleMinutes: 10 });
});

test("a new token works for exactly the token time", () => {
  const token = signSessionToken(USER, { tokenMinutes: 30 }, SECRET);
  const { id, iat, exp } = jwt.verify(token, SECRET);
  assert.equal(id, USER);
  assert.equal(exp - iat, 30 * 60);
});

// Runs the middleware with a token and tells what happened.
const runAuth = (token) =>
  new Promise((resolve) => {
    const req = { headers: { authorization: `Bearer ${token}` }, body: {} };
    const res = {
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        resolve({ status: this.code, body, req });
      },
    };
    authMiddleware(req, res, () => resolve({ status: "next", req }));
  });

test("an ended token is refused with a plain message; a fresh one works", async () => {
  const old = process.env.JWT_SECRET;
  process.env.JWT_SECRET = SECRET;
  try {
    const ended = jwt.sign({ id: USER, exp: Math.floor(Date.now() / 1000) - 60 }, SECRET);
    const refused = await runAuth(ended);
    assert.equal(refused.status, 401);
    assert.equal(refused.body.message, "Your session has ended. Please log in again.");

    const broken = await runAuth("not-a-token");
    assert.equal(broken.status, 401);
    assert.equal(broken.body.message, "Auth Failed!");

    const ok = await runAuth(signSessionToken(USER, { tokenMinutes: 30 }, SECRET));
    assert.equal(ok.status, "next");
    assert.equal(ok.req.userId, USER);
  } finally {
    process.env.JWT_SECRET = old;
  }
});
