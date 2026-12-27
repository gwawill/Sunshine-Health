import { test } from "node:test";
import assert from "node:assert/strict";
import { buildEntry, makeWriteAudit } from "../lib/audit.js";

const USER_ID = "3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";
const TARGET_ID = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

test("a full LLM entry keeps all its fields", () => {
  const entry = buildEntry({
    actorId: USER_ID,
    actorRole: "doctor",
    action: "llm.session_analysis",
    targetType: "SessionAnalysis",
    targetId: TARGET_ID,
    provider: "openai",
    model: "some-model",
    redactions: 4,
    outcome: "ok",
    durationMs: 1830,
  });
  assert.equal(entry.actorRole, "doctor");
  assert.equal(entry.redactions, 4);
  assert.equal(entry.durationMs, 1830);
});

test("outcome defaults to ok, and empty fields become null", () => {
  const entry = buildEntry({ actorId: USER_ID, actorRole: "admin", action: "settings.threshold" });
  assert.equal(entry.outcome, "ok");
  assert.equal(entry.targetId, null);
  assert.equal(entry.provider, null);
});

test("extra fields are dropped, so PHI cannot get in", () => {
  const entry = buildEntry({
    actorId: USER_ID,
    actorRole: "doctor",
    action: "plan.approve",
    patientName: "Jane Example",
    prompt: "the whole chat",
  });
  assert.equal(entry.patientName, undefined);
  assert.equal(entry.prompt, undefined);
});

test("system entries need no user and store no user id", () => {
  const entry = buildEntry({ actorId: USER_ID, actorRole: "system", action: "alert.escalate" });
  assert.equal(entry.actorId, null);
});

test("bad entries are refused loudly", () => {
  const base = { actorId: USER_ID, actorRole: "doctor", action: "plan.approve" };
  assert.throws(() => buildEntry({ ...base, actorRole: "nurse" }), /actorRole/);
  assert.throws(() => buildEntry({ ...base, action: "approved the plan" }), /action/);
  assert.throws(() => buildEntry({ ...base, actorId: "not-an-id" }), /actorId/);
  assert.throws(() => buildEntry({ ...base, targetId: "x" }), /targetId/);
  assert.throws(() => buildEntry({ ...base, outcome: "maybe" }), /outcome/);
  assert.throws(() => buildEntry({ ...base, redactions: -1 }), /redactions/);
  assert.throws(() => buildEntry({ ...base, durationMs: 1.5 }), /durationMs/);
  assert.throws(() => buildEntry(undefined), /actorRole/);
});

test("the writer saves the checked entry", async () => {
  let saved;
  const write = makeWriteAudit(async (data) => (saved = data));
  await write({ actorId: USER_ID, actorRole: "doctor", action: "alert.acknowledge", extra: "dropped" });
  assert.equal(saved.action, "alert.acknowledge");
  assert.equal(saved.extra, undefined);
});
