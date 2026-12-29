import { test } from "node:test";
import assert from "node:assert/strict";
import { makeLogPatientView, VIEW_ACTIONS } from "../lib/viewLog.js";
import { buildEntry } from "../lib/audit.js";

// Who opened which patient's data (spec B13, item 1, task T29).
const DOCTOR = "11111111-1111-4111-8111-111111111111";
const PATIENT = "22222222-2222-4222-8222-222222222222";

// A fake writer that checks entries the same way as the real one.
const fakeLog = () => {
  const lines = [];
  return { lines, log: makeLogPatientView(async (entry) => lines.push(buildEntry(entry))) };
};

test("each kind of view writes one line with the patient and the kind", async () => {
  const { lines, log } = fakeLog();
  for (const kind of Object.keys(VIEW_ACTIONS)) {
    assert.equal(await log({ actorId: DOCTOR, actorRole: "doctor", patientId: PATIENT, kind }), true);
  }
  assert.equal(lines.length, 5);
  assert.deepEqual(
    lines.map((l) => l.action),
    [
      "patient_data.view_progress",
      "patient_data.view_scores",
      "patient_data.view_plan",
      "patient_data.view_chat",
      "patient_data.view_summary",
    ]
  );
  for (const l of lines) {
    assert.equal(l.actorId, DOCTOR);
    assert.equal(l.actorRole, "doctor");
    assert.equal(l.targetType, "Patient");
    assert.equal(l.targetId, PATIENT);
  }
});

test("a patient opening their own data is not logged", async () => {
  const { lines, log } = fakeLog();
  assert.equal(await log({ actorId: PATIENT, actorRole: "patient", patientId: PATIENT, kind: "chat" }), false);
  assert.equal(lines.length, 0);
});

test("a line never holds patient data, only the allowed fields", async () => {
  const lines = [];
  const log = makeLogPatientView(async (entry) => lines.push(buildEntry({ ...entry, text: "I feel sad", name: "Ana" })));
  await log({ actorId: DOCTOR, actorRole: "doctor", patientId: PATIENT, kind: "chat" });
  assert.ok(!("text" in lines[0]) && !("name" in lines[0]));
  assert.deepEqual(Object.keys(lines[0]).sort(), [
    "action", "actorId", "actorRole", "durationMs", "model", "outcome", "provider", "redactions", "targetId", "targetType",
  ]);
});

test("an unknown kind is refused, and a failed write stops the view", async () => {
  const { log } = fakeLog();
  await assert.rejects(log({ actorId: DOCTOR, actorRole: "doctor", patientId: PATIENT, kind: "everything" }), /unknown kind/);
  const broken = makeLogPatientView(async () => {
    throw new Error("database down");
  });
  await assert.rejects(broken({ actorId: DOCTOR, actorRole: "doctor", patientId: PATIENT, kind: "plan" }), /database down/);
});
