import { test } from "node:test";
import assert from "node:assert/strict";
import { decideAccess, accessForPatients, shownAt } from "../lib/careAccess.js";
import { recentTrends, taskCompletion } from "../controllers/progressController.js";

// Who may see a patient's data (spec B12, item 1, task T28).
const NOW = new Date("2027-03-01T12:00:00Z");
const T = (s) => new Date(`${s}T10:00:00Z`);
const A = "doctor-a";
const B = "doctor-b";

const plan = (doctorId, version, day) => ({ doctorId, version, approvedAt: T(day) });
const visit = (status, day, extra = {}) => ({ status, endAt: T(day), chatEndedAt: null, referralConfirmed: null, ...extra });
const decide = (facts) => decideAccess({ doctorId: A, ...facts }, NOW);

test("current: approved the latest plan", () => {
  const r = decide({ plans: [plan(A, 1, "2027-01-10")], bookings: [visit("completed", "2027-01-10")] });
  assert.deepEqual(r, { kind: "current", until: null });
});

test("current: an open booking (pending or approved, not ended)", () => {
  assert.equal(decide({ bookings: [visit("pending", "2027-03-05")] }).kind, "current");
  assert.equal(decide({ bookings: [visit("approved", "2027-03-05")] }).kind, "current");
  // Old bookings from before T07 have no end time: still open.
  assert.equal(decide({ bookings: [visit("pending", "2027-01-01", { endAt: null })] }).kind, "current");
});

test("current: a chat summary waiting for this doctor's review", () => {
  assert.equal(decide({ bookings: [visit("completed", "2027-02-20")], waitingReviews: 1 }).kind, "current");
});

test("never: rejected, never accepted, or an unconfirmed referral", () => {
  assert.deepEqual(decide({ bookings: [visit("rejected", "2027-03-05")] }), { kind: "never", until: null });
  // Pending, but its time is over: it was never accepted.
  assert.equal(decide({ bookings: [visit("pending", "2027-02-01")] }).kind, "never");
  assert.equal(decide({ bookings: [visit("missed", "2027-02-01")] }).kind, "never");
  assert.equal(decide({ bookings: [visit("pending", "2027-03-05", { referralConfirmed: false })] }).kind, "never");
  assert.equal(decide({}).kind, "never");
});

test("hand-off: both doctors see everything until the new doctor approves a plan", () => {
  // A treated the patient and approved plan 1. B has the confirmed referral visit.
  const plans = [plan(A, 1, "2027-01-10")];
  assert.equal(decide({ plans, bookings: [visit("completed", "2027-01-10")] }).kind, "current", "A: latest plan");
  assert.equal(
    decideAccess({ doctorId: B, plans, bookings: [visit("approved", "2027-03-05", { referralConfirmed: true })] }, NOW).kind,
    "current",
    "B: open booking"
  );
});

test("hand-off: after the new doctor's plan, the first doctor sees up to that moment", () => {
  const plans = [plan(A, 1, "2027-01-10"), plan(B, 2, "2027-02-15"), plan(B, 3, "2027-02-25")];
  const r = decide({ plans, bookings: [visit("completed", "2027-01-10")] });
  assert.equal(r.kind, "former");
  // The FIRST plan by another doctor after A's care, not the latest one.
  assert.deepEqual(r.until, T("2027-02-15"));
});

test("a former doctor with a new open booking is current again", () => {
  const plans = [plan(A, 1, "2027-01-10"), plan(B, 2, "2027-02-15")];
  const r = decide({ plans, bookings: [visit("completed", "2027-01-10"), visit("approved", "2027-03-10")] });
  assert.equal(r.kind, "current");
});

test("care ends at the first other plan after the doctor's LAST care", () => {
  // A, then B, then A again (visit on Feb 20), then B again.
  const plans = [plan(A, 1, "2027-01-10"), plan(B, 2, "2027-01-20"), plan(A, 3, "2027-02-20"), plan(B, 4, "2027-02-26")];
  const r = decide({ plans, bookings: [visit("completed", "2027-01-10"), visit("completed", "2027-02-20")] });
  assert.deepEqual(r, { kind: "former", until: T("2027-02-26") });
});

test("shownAt: current sees all; former up to the end of care; never nothing", () => {
  const former = { kind: "former", until: T("2027-02-15") };
  assert.equal(shownAt({ kind: "current", until: null }, T("2027-02-28")), true);
  assert.equal(shownAt(former, T("2027-02-14")), true);
  // The hand-off moment is the other doctor's plan: not shown.
  assert.equal(shownAt(former, T("2027-02-15")), false, "the hand-off moment itself");
  assert.equal(shownAt(former, T("2027-02-16")), false);
  assert.equal(shownAt({ kind: "never", until: null }, T("2027-01-01")), false);
});

test("accessForPatients: one batch, each patient decided on their own facts", async () => {
  const asked = {};
  const db = {
    treatmentPlan: {
      findMany: async ({ where }) => {
        asked.plans = where;
        return [
          { patientId: "p1", ...plan(A, 1, "2027-01-10") },
          { patientId: "p2", ...plan(A, 1, "2027-01-05") },
          { patientId: "p2", ...plan(B, 2, "2027-02-01") },
        ];
      },
    },
    booking: {
      findMany: async ({ where }) => {
        asked.bookings = where;
        return [{ userId: "p2", ...visit("completed", "2027-01-05") }, { userId: "p3", ...visit("rejected", "2027-03-05") }];
      },
    },
    sessionAnalysis: { findMany: async () => [] },
  };
  const r = await accessForPatients(db, A, ["p1", "p2", "p3", "p1"], NOW);
  assert.equal(r.p1.kind, "current");
  assert.deepEqual(r.p2, { kind: "former", until: T("2027-02-01") });
  assert.equal(r.p3.kind, "never");
  assert.deepEqual(asked.bookings, { doctorId: A, userId: { in: ["p1", "p2", "p3"] } }, "only this doctor's bookings");
  assert.deepEqual(await accessForPatients(db, A, [], NOW), {});
});

test("trend in the appointment list: cut for a former doctor, none if never treated", async () => {
  const rows = [
    { patientId: "p1", createdAt: T("2027-02-20"), phq9Total: 3, gad7Total: 3 },
    { patientId: "p1", createdAt: T("2027-01-20"), phq9Total: 8, gad7Total: 6 },
    { patientId: "p2", createdAt: T("2027-01-20"), phq9Total: 9, gad7Total: 9 },
    { patientId: "p3", createdAt: T("2027-01-20"), phq9Total: 5, gad7Total: 5 },
  ];
  const db = { assessment: { findMany: async () => rows } };
  const access = {
    p1: { kind: "former", until: T("2027-02-01") },
    p2: { kind: "never", until: null },
    p3: { kind: "current", until: null },
  };
  const t = await recentTrends(db, ["p1", "p2", "p3"], 6, access);
  assert.deepEqual(t.p1.map((p) => p.phq9Total), [8], "the Feb 20 score is after the hand-off");
  assert.equal(t.p2, undefined);
  assert.deepEqual(t.p3.map((p) => p.phq9Total), [5]);
});

test("task ticks after a former doctor's care are not counted", () => {
  const p = {
    approvedAt: T("2027-01-10"),
    tasks: [{ text: "Walk", doneDates: [T("2027-01-30"), T("2027-01-31"), T("2027-02-05")] }],
  };
  const [walk] = taskCompletion(p, T("2027-02-01"));
  assert.equal(walk.sinceApproved, 2, "the Feb 5 tick is after the hand-off");
});
