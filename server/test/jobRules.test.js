import { test } from "node:test";
import assert from "node:assert/strict";
import { JOBS, jobSettings, queueNames, queuePrefix, afterFailure, checkPayload } from "../lib/jobRules.js";

test("each job type has three queues", () => {
  assert.deepEqual(queueNames("system.ping", ""), {
    main: "system.ping",
    wait: "system.ping.wait",
    failed: "system.ping.failed",
  });
});

test("unknown job types are refused", () => {
  assert.throws(() => jobSettings("nope.job"), /Unknown job/);
});

test("a failed job is tried again until the last try, then moved to failed", () => {
  const settings = { attempts: 3, retryDelayMs: 2000 };
  assert.deepEqual(afterFailure(1, settings), { action: "retry", nextAttempt: 2, delayMs: 2000 });
  assert.deepEqual(afterFailure(2, settings), { action: "retry", nextAttempt: 3, delayMs: 2000 });
  assert.deepEqual(afterFailure(3, settings), { action: "fail" });
});

test("every known job has sensible retry settings", () => {
  for (const [name, s] of Object.entries(JOBS)) {
    assert.ok(Number.isInteger(s.attempts) && s.attempts >= 1, name);
    assert.ok(Number.isInteger(s.retryDelayMs) && s.retryDelayMs >= 100, name);
  }
});

test("payloads may hold ids and numbers", () => {
  const ok = { analysisId: "3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f", attempt: 1, urgent: false, note: null };
  assert.equal(checkPayload(ok), ok);
});

test("payloads may not hold long text, lists or nested objects (no health data in jobs)", () => {
  assert.throws(() => checkPayload({ chat: "x".repeat(101) }), /short id/);
  assert.throws(() => checkPayload({ answers: [1, 2, 3] }), /short id/);
  assert.throws(() => checkPayload({ patient: { name: "Jane" } }), /short id/);
  assert.throws(() => checkPayload("text"), /must be an object/);
  assert.throws(() => checkPayload(null), /must be an object/);
});


test("QUEUE_PREFIX keeps test queues apart from normal ones", () => {
  assert.deepEqual(queueNames("analysis.session", "test."), {
    main: "test.analysis.session",
    wait: "test.analysis.session.wait",
    failed: "test.analysis.session.failed",
  });
  assert.equal(queuePrefix({}), "");
  assert.equal(queuePrefix({ QUEUE_PREFIX: "test." }), "test.");
  assert.throws(() => queuePrefix({ QUEUE_PREFIX: "Bad Prefix!" }), /QUEUE_PREFIX/);
});
