import { test } from "node:test";
import assert from "node:assert/strict";
import { makeRequireRole } from "../middleware/requireRole.js";

// A fake user store, so the tests need no database.
const USERS = {
  admin: { id: "admin", isAdmin: true, isDoctor: false },
  doctor: { id: "doctor", isAdmin: false, isDoctor: true },
  patient: { id: "patient", isAdmin: false, isDoctor: false },
};
const requireRole = makeRequireRole(async (id) => USERS[id] ?? null);

// Runs a middleware and reports what it did.
const run = async (middleware, userId) => {
  const req = { userId };
  const out = { status: null, body: null, nextCalled: false };
  const res = {
    status(code) {
      out.status = code;
      return this;
    },
    json(body) {
      out.body = body;
      return this;
    },
  };
  await middleware(req, res, () => {
    out.nextCalled = true;
  });
  return { ...out, user: req.user };
};

test("admin route lets an admin through and sets req.user", async () => {
  const out = await run(requireRole("admin"), "admin");
  assert.equal(out.nextCalled, true);
  assert.equal(out.user.id, "admin");
});

test("admin route blocks a patient with 403", async () => {
  const out = await run(requireRole("admin"), "patient");
  assert.equal(out.nextCalled, false);
  assert.equal(out.status, 403);
});

test("admin route blocks a doctor with 403", async () => {
  const out = await run(requireRole("admin"), "doctor");
  assert.equal(out.status, 403);
});

test("doctor route lets a doctor through", async () => {
  const out = await run(requireRole("doctor"), "doctor");
  assert.equal(out.nextCalled, true);
});

test("doctor route blocks a patient with 403", async () => {
  const out = await run(requireRole("doctor"), "patient");
  assert.equal(out.status, 403);
});

test("a deleted user gets 401", async () => {
  const out = await run(requireRole("admin"), "gone");
  assert.equal(out.status, 401);
  assert.equal(out.nextCalled, false);
});

test("no user id gets 401", async () => {
  const out = await run(requireRole("doctor"), undefined);
  assert.equal(out.status, 401);
});

test("a database error gives 500, not a pass", async () => {
  const broken = makeRequireRole(async () => {
    throw new Error("db down");
  });
  const out = await run(broken("admin"), "admin");
  assert.equal(out.status, 500);
  assert.equal(out.nextCalled, false);
});

test("an unknown role name fails at once", () => {
  assert.throws(() => requireRole("superuser"), /Unknown role/);
});
