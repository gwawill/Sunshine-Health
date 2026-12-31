import { test } from "node:test";
import assert from "node:assert/strict";
import { planAdminSeed } from "../lib/seedAdmin.js";

const ENV = { ADMIN_EMAIL: "boss@example.com", ADMIN_PASSWORD: "Strong123!" };

test("no ADMIN_EMAIL: skip quietly", () => {
  assert.equal(planAdminSeed({}, null).action, "skip");
  assert.equal(planAdminSeed({ ADMIN_EMAIL: "  " }, null).action, "skip");
});

test("no account yet: create it, with the default name", () => {
  const plan = planAdminSeed(ENV, null);
  assert.equal(plan.action, "create");
  assert.equal(plan.email, "boss@example.com");
  assert.equal(plan.name, "Admin");
});

test("ADMIN_NAME is used when set", () => {
  assert.equal(planAdminSeed({ ...ENV, ADMIN_NAME: "Dr Boss" }, null).name, "Dr Boss");
});

test("account exists but is not admin: promote, without a password", () => {
  const plan = planAdminSeed({ ADMIN_EMAIL: ENV.ADMIN_EMAIL }, { isAdmin: false });
  assert.equal(plan.action, "promote");
  assert.match(plan.message, /Password not changed/);
});

test("already admin: nothing to do", () => {
  assert.equal(planAdminSeed(ENV, { isAdmin: true }).action, "none");
});

test("creating needs a password that passes the register rule", () => {
  assert.match(planAdminSeed({ ADMIN_EMAIL: ENV.ADMIN_EMAIL }, null).message, /Set ADMIN_PASSWORD/);
  const weak = planAdminSeed({ ...ENV, ADMIN_PASSWORD: "admin" }, null);
  assert.equal(weak.action, "error");
  assert.match(weak.message, /ADMIN_PASSWORD: Password must have at least 8/);
});

test("a bad email is an error", () => {
  assert.equal(planAdminSeed({ ...ENV, ADMIN_EMAIL: "not-an-email" }, null).action, "error");
});

test("the password never appears in any message", () => {
  for (const existing of [null, { isAdmin: false }, { isAdmin: true }]) {
    assert.ok(!planAdminSeed(ENV, existing).message.includes(ENV.ADMIN_PASSWORD));
  }
  assert.ok(!planAdminSeed({ ...ENV, ADMIN_PASSWORD: "weakpass" }, null).message.includes("weakpass"));
});

// ---- An account made with Google or Microsoft has no password (T36, spec B18) ----
test("account with no password: promote and set ADMIN_PASSWORD", () => {
  const plan = planAdminSeed(ENV, { isAdmin: false, hasPassword: false });
  assert.equal(plan.action, "promote");
  assert.equal(plan.setPassword, true);
});

test("account with no password and no ADMIN_PASSWORD: stop with a clear message", () => {
  const plan = planAdminSeed({ ADMIN_EMAIL: ENV.ADMIN_EMAIL }, { isAdmin: false, hasPassword: false });
  assert.equal(plan.action, "error");
  assert.match(plan.message, /ADMIN_PASSWORD/);
});

test("account with no password and a weak ADMIN_PASSWORD: refused", () => {
  assert.equal(planAdminSeed({ ...ENV, ADMIN_PASSWORD: "abc" }, { isAdmin: false, hasPassword: false }).action, "error");
});
