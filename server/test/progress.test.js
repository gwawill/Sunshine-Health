import { test } from "node:test";
import assert from "node:assert/strict";
import { taskCompletion, recentTrends, doctorSeesPatient } from "../controllers/progressController.js";

const D = (s) => new Date(`${s}T00:00:00Z`);
const NOW = new Date("2027-01-20T12:00:00Z");

test("task completion: last 7 days and since the plan was approved", () => {
  const plan = {
    approvedAt: new Date("2027-01-10T09:00:00Z"),
    tasks: [
      { text: "Walk", doneDates: [D("2027-01-09"), D("2027-01-10"), D("2027-01-13"), D("2027-01-14"), D("2027-01-20")] },
      { text: "Sleep", doneDates: [] },
    ],
  };
  assert.deepEqual(taskCompletion(plan, NOW), [
    // 14th to 20th are the last 7 days; the 9th was before the plan.
    { text: "Walk", lastSevenDays: 2, sinceApproved: 4, daysSinceApproved: 11 },
    { text: "Sleep", lastSevenDays: 0, sinceApproved: 0, daysSinceApproved: 11 },
  ]);
});

test("trends: the last few scores of each patient, oldest first", async () => {
  const rows = [5, 4, 3, 2, 1].map((n) => ({ patientId: "p1", createdAt: D(`2027-01-0${n}`), phq9Total: n, gad7Total: n }));
  const db = { assessment: { findMany: async () => [...rows, { patientId: "p2", createdAt: D("2027-01-01"), phq9Total: 9, gad7Total: 9 }] } };
  const t = await recentTrends(db, ["p1", "p2"], 3);
  assert.deepEqual(t.p1.map((p) => p.phq9Total), [3, 4, 5]);
  assert.deepEqual(t.p2.map((p) => p.phq9Total), [9]);
  assert.deepEqual(await recentTrends(db, []), {});
});

test("a doctor sees a patient only with a booking that is not an unconfirmed referral", async () => {
  let asked;
  const db = { booking: { count: async ({ where }) => { asked = where; return 0; } } };
  assert.equal(await doctorSeesPatient(db, "d1", "p1"), false);
  assert.deepEqual(asked.OR, [{ referralConfirmed: null }, { referralConfirmed: true }]);
});
