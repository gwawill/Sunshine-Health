import { test } from "node:test";
import assert from "node:assert/strict";
import { checkReview, approveReview, ReviewError } from "../lib/plans.js";

const NOW = new Date("2027-01-15T10:00:00Z");
const GOOD_BODY = {
  summary: "Sleeps badly; agreed a sleep routine and a safety plan.",
  plan: {
    goals: ["Sleep 7 hours", "  "],
    patientTasks: ["Bed at 22:30", "Walk 20 minutes a day"],
    careSteps: ["Check sleep next visit"],
    warningSigns: ["Thoughts of self-harm"],
  },
  nextAppointmentDate: "2027-01-29",
  riskMark: "right",
};
const AI_READY = { riskLevel: "high" };
const AI_FAILED = { riskLevel: null };

const issue = (body, analysis = AI_READY) => {
  try {
    checkReview(body, analysis, NOW);
    return null;
  } catch (err) {
    assert.ok(err instanceof ReviewError);
    return err.message;
  }
};

test("a good review is accepted; empty lines are dropped", () => {
  const r = checkReview(GOOD_BODY, AI_READY, NOW);
  assert.deepEqual(r.plan.goals, ["Sleep 7 hours"]);
  assert.equal(r.riskMark, "right");
  assert.equal(r.nextAppointmentDate.toISOString().slice(0, 10), "2027-01-29");
});

test("summary and every plan part are required", () => {
  assert.match(issue({ ...GOOD_BODY, summary: "  " }), /summary/);
  for (const part of ["goals", "patientTasks", "careSteps", "warningSigns"]) {
    assert.match(issue({ ...GOOD_BODY, plan: { ...GOOD_BODY.plan, [part]: [""] } }), new RegExp(part), part);
  }
});

test("the next appointment must be a real date from today to one year ahead", () => {
  assert.match(issue({ ...GOOD_BODY, nextAppointmentDate: "" }), /nextAppointmentDate/);
  assert.match(issue({ ...GOOD_BODY, nextAppointmentDate: "2027-02-30" }), /real date/);
  assert.match(issue({ ...GOOD_BODY, nextAppointmentDate: "2027-01-14" }), /from tomorrow/);
  assert.match(issue({ ...GOOD_BODY, nextAppointmentDate: "2028-03-01" }), /one year/);
  assert.equal(issue({ ...GOOD_BODY, nextAppointmentDate: "2027-01-15" }), null, "today is fine");
});

test("when the AI gave a risk level, the doctor must mark it right or wrong", () => {
  assert.match(issue({ ...GOOD_BODY, riskMark: undefined }), /riskMark/);
  assert.match(issue({ ...GOOD_BODY, riskMark: "maybe" }), /riskMark/);
});

test("when the AI failed, there is no risk mark", () => {
  const r = checkReview({ ...GOOD_BODY, riskMark: undefined }, AI_FAILED, NOW);
  assert.equal(r.riskMark, null);
  assert.equal(checkReview(GOOD_BODY, AI_FAILED, NOW).riskMark, null, "a mark sent anyway is ignored");
});

test("a plan with medication is refused", () => {
  assert.match(issue({ ...GOOD_BODY, plan: { ...GOOD_BODY.plan, careSteps: ["Start sertraline 50mg"] } }), /medication/);
});

// ---- approve: one transaction with a fake database ----
const fakeDb = ({ status = "ready", existingPlans = [], alerts = [] } = {}) => {
  const state = { analysis: { id: "a1", status }, plans: existingPlans.map((p) => ({ ...p })), tasks: [], notifications: [], alerts: alerts.map((a) => ({ ...a })) };
  const tx = {
    sessionAnalysis: {
      updateMany: async ({ where, data }) => {
        if (!where.status.in.includes(state.analysis.status)) return { count: 0 };
        Object.assign(state.analysis, data);
        return { count: 1 };
      },
    },
    treatmentPlan: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const p of state.plans) if (p.patientId === where.patientId && p.status === where.status) { Object.assign(p, data); count++; }
        return { count };
      },
      findFirst: async ({ where }) => state.plans.filter((p) => p.patientId === where.patientId).sort((a, b) => b.version - a.version)[0] ?? null,
      create: async ({ data }) => { const p = { id: `plan-${data.version}`, ...data }; state.plans.push(p); return { id: p.id, version: p.version }; },
    },
    planTask: { createMany: async ({ data }) => state.tasks.push(...data) },
    notification: { create: async ({ data }) => state.notifications.push(data) },
    alert: {
      findMany: async ({ where }) => state.alerts.filter((a) => a.refId === where.refId && a.status === where.status).map((a) => ({ id: a.id })),
      updateMany: async ({ where, data }) => { let count = 0; for (const a of state.alerts) if (where.id.in.includes(a.id) && a.status === where.status) { Object.assign(a, data); count++; } return { count }; },
    },
  };
  return { state, db: { $transaction: (fn) => fn(tx) } };
};
const ANALYSIS = { id: "a1", patientId: "p1" };
const REVIEW = checkReview(GOOD_BODY, AI_READY, NOW);

test("first approval: plan version 1, tasks saved, analysis reviewed, patient told", async () => {
  const { state, db } = fakeDb();
  const { plan } = await approveReview({ db, analysis: ANALYSIS, doctorId: "d1", review: REVIEW, clock: () => NOW });
  assert.equal(plan.version, 1);
  assert.equal(state.analysis.status, "reviewed");
  assert.equal(state.analysis.riskMark, "right");
  assert.equal(state.analysis.reviewSummary, REVIEW.summary);
  assert.deepEqual(state.tasks.map((t) => [t.text, t.sortOrder]), [["Bed at 22:30", 0], ["Walk 20 minutes a day", 1]]);
  assert.equal(state.notifications[0].userId, "p1");
  assert.equal(state.notifications[0].message, "Your care plan is ready.");
});

test("a later approval makes version 2 and replaces the old plan", async () => {
  const { state, db } = fakeDb({ existingPlans: [{ id: "plan-1", patientId: "p1", version: 1, status: "approved" }] });
  const { plan } = await approveReview({ db, analysis: ANALYSIS, doctorId: "d1", review: REVIEW });
  assert.equal(plan.version, 2);
  assert.equal(state.plans.find((p) => p.id === "plan-1").status, "replaced");
  assert.equal(state.plans.filter((p) => p.status === "approved").length, 1);
});

test("approving twice is refused, and nothing is saved twice", async () => {
  const { state, db } = fakeDb({ status: "reviewed" });
  await assert.rejects(() => approveReview({ db, analysis: ANALYSIS, doctorId: "d1", review: REVIEW }), (err) => err.status === 409);
  assert.equal(state.plans.length, 0);
  assert.equal(state.notifications.length, 0);
});

test("approving the review closes this chat's open alert, and only that one", async () => {
  const { state, db } = fakeDb({ alerts: [
    { id: "al-1", refId: "a1", status: "open" },
    { id: "al-2", refId: "other", status: "open" },
  ] });
  const out = await approveReview({ db, analysis: ANALYSIS, doctorId: "d1", doctorUserId: "u-doc", review: REVIEW, clock: () => NOW });
  assert.deepEqual(out.acknowledgedAlertIds, ["al-1"]);
  const [mine, other] = state.alerts;
  assert.equal(mine.status, "acknowledged");
  assert.equal(mine.acknowledgedById, "u-doc");
  assert.equal(mine.acknowledgedAt, NOW);
  assert.equal(other.status, "open");
});

test("a tag left in the summary or plan blocks the approval", () => {
  assert.match(
    issue({ ...GOOD_BODY, plan: { ...GOOD_BODY.plan, patientTasks: ["If you feel unsafe, contact [PHONE] right away."] } }),
    /Please replace \[PHONE\] with real text/
  );
  assert.match(issue({ ...GOOD_BODY, summary: "[PATIENT_2] sleeps badly." }), /\[PATIENT_2\]/);
  assert.equal(issue({ ...GOOD_BODY, summary: "Uses [brackets] and 988." }), null, "normal brackets are fine");
});

test("a doctor behind UTC can pick their own tomorrow in the evening", () => {
  // 7:30 PM on Dec 28 in New York is already Dec 29 in UTC.
  // The website offers dates from the doctor's tomorrow: Dec 29.
  const lateEvening = new Date("2026-12-29T00:30:00Z");
  const r = checkReview({ ...GOOD_BODY, nextAppointmentDate: "2026-12-29" }, AI_READY, lateEvening);
  assert.equal(r.nextAppointmentDate.toISOString().slice(0, 10), "2026-12-29");
});
