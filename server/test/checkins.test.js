import { test } from "node:test";
import assert from "node:assert/strict";
import moment from "moment";
import { readCheckIn, submitCheckIn, CheckInError } from "../lib/checkins.js";
import { makeEngagement } from "../lib/engagement.js";
import { weekStartOf } from "../lib/weeks.js";

// A Wednesday, 10:00 server time.
const WED_10 = moment("2027-01-13T10:00:00").toDate();
const quiet = { error() {}, info() {} };

// ---- answers ----
test("good answers are accepted; the note is trimmed and optional", () => {
  assert.deepEqual(readCheckIn({ mood: 4, selfHarm: 0, note: "  ok week " }), { mood: 4, selfHarm: 0, note: "ok week", highRisk: false, reasons: [] });
  assert.equal(readCheckIn({ mood: 3, selfHarm: 0 }).note, null);
  assert.equal(readCheckIn({ mood: 3, selfHarm: 0, note: "   " }).note, null);
});

test("mood 1 or self-harm above 0 is high risk", () => {
  assert.deepEqual(readCheckIn({ mood: 1, selfHarm: 0 }).reasons, ["very-low-mood"]);
  assert.deepEqual(readCheckIn({ mood: 5, selfHarm: 1 }).reasons, ["self-harm-answer"]);
  assert.equal(readCheckIn({ mood: 2, selfHarm: 0 }).highRisk, false);
});

test("bad answers are refused", () => {
  for (const body of [{}, { mood: 0, selfHarm: 0 }, { mood: 6, selfHarm: 0 }, { mood: 3, selfHarm: 4 }, { mood: "3", selfHarm: 0 }, { mood: 3, selfHarm: 0, note: 5 }, { mood: 3, selfHarm: 0, note: "x".repeat(501) }]) {
    assert.throws(() => readCheckIn(body), CheckInError, JSON.stringify(body).slice(0, 40));
  }
});

// ---- saving ----
const checkInDb = ({ plan = { id: "plan-1", doctorId: "doc-1", doctor: { userId: "u-doc" } }, duplicate = false } = {}) => {
  const state = { checkIns: [], alerts: [] };
  const tx = {
    checkIn: {
      create: async ({ data }) => {
        if (duplicate) throw Object.assign(new Error("unique"), { code: "P2002" });
        const c = { id: "ci-1", ...data };
        state.checkIns.push(c);
        return c;
      },
    },
    alert: { create: async ({ data }) => { const a = { id: "al-1", ...data }; state.alerts.push(a); return a; } },
  };
  return { state, db: { treatmentPlan: { findFirst: async () => plan }, $transaction: (fn) => fn(tx) } };
};

test("a calm check-in is saved for this week, with no alert", async () => {
  const { state, db } = checkInDb();
  const r = await submitCheckIn({ db, patientId: "p1", body: { mood: 4, selfHarm: 0 }, clock: () => WED_10 });
  assert.equal(r.alert, null);
  assert.equal(state.checkIns[0].weekStart.toISOString(), "2027-01-11T00:00:00.000Z", "Monday of that week");
  assert.equal(state.checkIns[0].planId, "plan-1");
});

test("a high-risk check-in saves an alert for the doctor at the same time", async () => {
  const { state, db } = checkInDb();
  const r = await submitCheckIn({ db, patientId: "p1", body: { mood: 1, selfHarm: 2 }, clock: () => WED_10 });
  assert.equal(r.doctorUserId, "u-doc");
  assert.equal(state.alerts.length, 1);
  assert.deepEqual(
    { type: state.alerts[0].type, source: state.alerts[0].source, refId: state.alerts[0].refId, doctorId: state.alerts[0].doctorId, stage: state.alerts[0].stage },
    { type: "high-risk", source: "checkin", refId: "ci-1", doctorId: "doc-1", stage: "doctor" }
  );
});

test("no plan yet: refused (409); twice in a week: refused (409)", async () => {
  await assert.rejects(submitCheckIn({ db: checkInDb({ plan: null }).db, patientId: "p1", body: { mood: 3, selfHarm: 0 } }), (e) => e.status === 409);
  await assert.rejects(submitCheckIn({ db: checkInDb({ duplicate: true }).db, patientId: "p1", body: { mood: 3, selfHarm: 0 } }), (e) => e.status === 409 && /already/.test(e.message));
});

// ---- reminders and "stopped engaging" ----
const DAY = (s) => new Date(`${s}T00:00:00Z`);
const engagementWorld = ({ checkIns = [], firstApproved = moment("2026-12-01T10:00:00").toDate(), notes = [], alerts = [], doneToday = false } = {}) => {
  const state = { notes: [...notes], alerts: [...alerts], sent: [] };
  const db = {
    treatmentPlan: {
      findMany: async () => [{ patientId: "p1", doctorId: "doc-1", tasks: [{ doneDates: doneToday ? [DAY("2027-01-13")] : [] }, { doneDates: [DAY("2027-01-13")] }] }],
      groupBy: async () => [{ patientId: "p1", _min: { approvedAt: firstApproved } }],
    },
    notification: {
      findMany: async ({ where }) => state.notes.filter((n) => n.type === where.type && n.createdAt >= where.createdAt.gte),
      createMany: async ({ data }) => { for (const n of data) state.notes.push({ ...n }); return { count: data.length }; },
    },
    checkIn: {
      findMany: async ({ where }) => {
        const weeks = where.weekStart.in ?? [where.weekStart];
        return checkIns.filter((c) => weeks.some((w) => w.getTime() === c.weekStart.getTime())).map(() => ({ patientId: "p1" }));
      },
    },
    alert: {
      findMany: async ({ where }) => state.alerts.filter((a) => a.type === where.type && a.createdAt >= where.createdAt.gte),
      create: async ({ data }) => { const a = { id: `al-${state.alerts.length + 1}`, ...data, doctor: { userId: "u-doc" } }; state.alerts.push(a); return a; },
    },
  };
  const sendAlert = async (alert, userId) => state.sent.push([alert.type, userId]);
  return { state, db, sendAlert };
};
const run = (w, when) => makeEngagement({ db: w.db, sendAlert: w.sendAlert, clock: () => when, log: quiet })();

test("from 9:00: one task reminder a day if tasks are not all ticked", async () => {
  const w = engagementWorld({ checkIns: [{ weekStart: weekStartOf(WED_10) }, { weekStart: DAY("2027-01-04") }, { weekStart: DAY("2026-12-28") }] });
  assert.equal((await run(w, moment("2027-01-13T08:59:00").toDate())).taskReminders, 0, "not before 9:00");
  assert.equal((await run(w, WED_10)).taskReminders, 1);
  assert.equal((await run(w, WED_10)).taskReminders, 0, "only once a day");
  assert.match(w.state.notes[0].message, /reminder/);
  assert.equal(w.state.notes[0].onClickPath, "/my-plan");
});

test("no task reminder when today's tasks are all ticked", async () => {
  const w = engagementWorld({ doneToday: true });
  assert.equal((await run(w, WED_10)).taskReminders, 0);
});

test("one check-in prompt a week, only if not checked in yet", async () => {
  const w = engagementWorld();
  assert.equal((await run(w, moment("2027-01-11T08:00:00").toDate())).checkInPrompts, 0, "not Monday before 9:00");
  assert.equal((await run(w, WED_10)).checkInPrompts, 1);
  assert.equal((await run(w, WED_10)).checkInPrompts, 0, "only once a week");
  const done = engagementWorld({ checkIns: [{ weekStart: weekStartOf(WED_10) }] });
  assert.equal((await run(done, WED_10)).checkInPrompts, 0, "already checked in");
});

test("two missed check-ins in a row: one 'stopped engaging' alert to the doctor", async () => {
  const w = engagementWorld();
  assert.equal((await run(w, WED_10)).disengaged, 1);
  assert.deepEqual(w.state.sent, [["disengaged", "u-doc"]]);
  assert.equal((await run(w, WED_10)).disengaged, 0, "at most once a week");
});

test("no 'stopped engaging' alert if one of the two weeks had a check-in", async () => {
  const w = engagementWorld({ checkIns: [{ weekStart: DAY("2027-01-04") }] });
  assert.equal((await run(w, WED_10)).disengaged, 0);
});

test("no 'stopped engaging' alert if the plan is newer than two weeks", async () => {
  const w = engagementWorld({ firstApproved: moment("2027-01-05T10:00:00").toDate() });
  assert.equal((await run(w, WED_10)).disengaged, 0);
});
