import { test } from "node:test";
import assert from "node:assert/strict";
import { alertTiming, alertMessage, newAlertData } from "../lib/alerts.js";
import { nextStep, makeAlertTimers, makeReviewDeadlines } from "../lib/alertTimers.js";

const MIN = 60 * 1000;
const T0 = new Date("2027-01-15T10:00:00Z");
const at = (minutes) => new Date(T0.getTime() + minutes * MIN);
const TIMING = alertTiming({});
const quiet = { error() {} };

// ---- settings ----
test("default timing: resend at 15, admin at 30, admin reminder every 15 minutes", () => {
  assert.deepEqual(TIMING, { resendMs: 15 * MIN, adminMs: 30 * MIN, adminRepeatMs: 15 * MIN });
});

test("timing can be shortened for tests, and bad values are refused", () => {
  assert.deepEqual(alertTiming({ ALERT_RESEND_MINUTES: "1", ALERT_ADMIN_MINUTES: "2", ALERT_ADMIN_REPEAT_MINUTES: "1" }), { resendMs: MIN, adminMs: 2 * MIN, adminRepeatMs: MIN });
  assert.throws(() => alertTiming({ ALERT_RESEND_MINUTES: "0" }), /ALERT_RESEND_MINUTES/);
  assert.throws(() => alertTiming({ ALERT_RESEND_MINUTES: "30", ALERT_ADMIN_MINUTES: "20" }), /more than/);
});

test("a new alert waits 15 minutes for the doctor", () => {
  assert.equal(newAlertData({ type: "high-risk", source: "session", patientId: "p", doctorId: "d" }, T0, TIMING).nextActionAt.getTime(), at(15).getTime());
});

// ---- the steps ----
test("step 1 (15 min): back to the doctor; next look at 30 minutes after it was made", () => {
  const step = nextStep({ stage: "doctor", createdAt: T0 }, at(15), TIMING);
  assert.deepEqual(step, { stage: "doctor-resent", nextActionAt: at(30), to: "doctor" });
});

test("if the server was down past 30 minutes, the admin step comes at once", () => {
  assert.deepEqual(nextStep({ stage: "doctor", createdAt: T0 }, at(45), TIMING).nextActionAt, at(45));
});

test("step 2 (30 min): to the admins; then every 15 minutes", () => {
  assert.deepEqual(nextStep({ stage: "doctor-resent", createdAt: T0 }, at(30), TIMING), { stage: "admin", nextActionAt: at(45), to: "admins" });
  assert.deepEqual(nextStep({ stage: "admin", createdAt: T0 }, at(45), TIMING), { stage: "admin", nextActionAt: at(60), to: "admins" });
});

test("admins are told it was not acknowledged in time", () => {
  assert.match(alertMessage({ type: "high-risk", stage: "admin" }), /^Not acknowledged in time/);
  assert.doesNotMatch(alertMessage({ type: "high-risk", stage: "doctor-resent" }), /Not acknowledged/);
  assert.match(alertMessage({ type: "review-overdue", stage: "admin" }), /24 hours/);
});

// ---- a whole alert life, with a fake database and a fake clock ----
const world = ({ admins = ["admin-1", "admin-2"] } = {}) => {
  const state = {
    alerts: [{ id: "al-1", type: "high-risk", status: "open", stage: "doctor", createdAt: T0, nextActionAt: at(15), doctor: { userId: "u-doc" } }],
    sent: [],
  };
  const db = {
    alert: {
      findMany: async ({ where }) => state.alerts.filter((a) => a.status === where.status && where.type.in.includes(a.type) && a.nextActionAt <= where.nextActionAt.lte).map((a) => ({ ...a })),
      updateMany: async ({ where, data }) => {
        const a = state.alerts.find((x) => x.id === where.id);
        if (!a || a.status !== where.status || a.stage !== where.stage || a.nextActionAt > where.nextActionAt.lte) return { count: 0 };
        Object.assign(a, data);
        return { count: 1 };
      },
    },
    user: { findMany: async () => admins.map((id) => ({ id })) },
  };
  const sendAlert = async (alert, userId) => state.sent.push([alert.stage, userId]);
  return { state, db, sendAlert };
};

test("an alert nobody acknowledges: doctor at 15, admins at 30, admins again at 45", async () => {
  const { state, db, sendAlert } = world();
  let now = at(14);
  const run = makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => now, log: quiet });

  assert.deepEqual(await run(), { due: 0, moved: 0 }, "nothing before 15 minutes");
  now = at(15);
  await run();
  assert.deepEqual(state.sent, [["doctor-resent", "u-doc"]]);
  now = at(29);
  await run();
  assert.equal(state.sent.length, 1, "nothing more before 30 minutes");
  now = at(30);
  await run();
  assert.deepEqual(state.sent.slice(1), [["admin", "admin-1"], ["admin", "admin-2"]]);
  now = at(45);
  await run();
  assert.deepEqual(state.sent.slice(3), [["admin", "admin-1"], ["admin", "admin-2"]]);
});

test("once acknowledged, nothing more is sent", async () => {
  const { state, db, sendAlert } = world();
  let now = at(15);
  const run = makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => now, log: quiet });
  await run();
  state.alerts[0].status = "acknowledged";
  now = at(30);
  await run();
  now = at(60);
  await run();
  assert.deepEqual(state.sent, [["doctor-resent", "u-doc"]]);
});

test("two runs at the same moment never send the same step twice", async () => {
  const { state, db, sendAlert } = world();
  const run = makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => at(15), log: quiet });
  await Promise.all([run(), run()]);
  assert.deepEqual(state.sent, [["doctor-resent", "u-doc"]]);
});

test("the state lives in the database: a new timer (after a restart) carries on", async () => {
  const { state, db, sendAlert } = world();
  await makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => at(15), log: quiet })();
  // "Restart": a brand-new timer object, same database.
  await makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => at(30), log: quiet })();
  assert.deepEqual(state.sent.map((s) => s[0]), ["doctor-resent", "admin", "admin"]);
});

test("with no admin, the alert still moves on and the problem is logged", async () => {
  const { state, db, sendAlert } = world({ admins: [] });
  const errors = [];
  state.alerts[0].stage = "doctor-resent";
  state.alerts[0].nextActionAt = at(30);
  await makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => at(30), log: { error: (m) => errors.push(m) } })();
  assert.equal(state.alerts[0].stage, "admin");
  assert.match(errors[0], /no admin/);
});

// ---- the review deadline ----
const reviewWorld = () => {
  const state = {
    analyses: [
      { id: "late", status: "ready", reviewDueAt: at(-1), overdueAlertSent: false, patientId: "p1", doctorId: "d1" },
      { id: "not-yet", status: "ready", reviewDueAt: at(60), overdueAlertSent: false, patientId: "p2", doctorId: "d1" },
      { id: "done", status: "reviewed", reviewDueAt: at(-60), overdueAlertSent: false, patientId: "p3", doctorId: "d1" },
    ],
    alerts: [],
    sent: [],
  };
  const tx = {
    sessionAnalysis: {
      updateMany: async ({ where, data }) => {
        const a = state.analyses.find((x) => x.id === where.id);
        if (!a || a.overdueAlertSent !== where.overdueAlertSent || !where.status.in.includes(a.status)) return { count: 0 };
        Object.assign(a, data);
        return { count: 1 };
      },
    },
    alert: { create: async ({ data }) => { const al = { id: `al-${state.alerts.length + 1}`, ...data }; state.alerts.push(al); return al; } },
  };
  const db = {
    sessionAnalysis: {
      findMany: async ({ where }) => state.analyses.filter((a) => where.status.in.includes(a.status) && a.reviewDueAt <= where.reviewDueAt.lte && a.overdueAlertSent === where.overdueAlertSent),
    },
    user: { findMany: async () => [{ id: "admin-1" }] },
    $transaction: (fn) => fn(tx),
  };
  const sendAlert = async (alert, userId) => state.sent.push([alert.type, alert.refId, userId]);
  return { state, db, sendAlert };
};

test("a review more than 24 hours late tells the admin, once", async () => {
  const { state, db, sendAlert } = reviewWorld();
  const run = makeReviewDeadlines({ db, sendAlert, timing: TIMING, clock: () => T0, log: quiet });
  assert.deepEqual(await run(), { late: 1, alerted: 1 });
  assert.deepEqual(state.sent, [["review-overdue", "late", "admin-1"]]);
  const al = state.alerts[0];
  assert.equal(al.stage, "admin");
  assert.equal(al.source, "system");
  assert.equal(al.refId, "late", "so approving that review closes it");
  assert.equal(state.analyses[0].overdueAlertSent, true);
  assert.deepEqual(await run(), { late: 0, alerted: 0 }, "not twice");
});

test("reviews not yet late, or already done, are left alone", async () => {
  const { state, db, sendAlert } = reviewWorld();
  await makeReviewDeadlines({ db, sendAlert, timing: TIMING, clock: () => T0, log: quiet })();
  assert.deepEqual(state.alerts.map((a) => a.refId), ["late"]);
});

test("times with microseconds (from the database) still move on", async () => {
  // The database may return a time that differs from what was written by
  // less than a millisecond. The step must not depend on an exact match.
  const { state, db, sendAlert } = world();
  state.alerts[0].nextActionAt = new Date(at(15).getTime() + 0.4);
  await makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => at(16), log: quiet })();
  assert.equal(state.alerts[0].stage, "doctor-resent");
});

test("a 'stopped engaging' alert is not passed on to the admins", async () => {
  const { state, db, sendAlert } = world();
  state.alerts[0].type = "disengaged";
  await makeAlertTimers({ db, sendAlert, timing: TIMING, clock: () => at(60), log: quiet })();
  assert.equal(state.alerts[0].stage, "doctor");
  assert.deepEqual(state.sent, []);
});
