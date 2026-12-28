import { test } from "node:test";
import assert from "node:assert/strict";
import { makeSessionAnalysisJob } from "../worker/jobs/sessionAnalysis.js";
import { makeStartAnalysis, makeRequeueStuck } from "../lib/analysisStart.js";
import { llmConfig } from "../llm/config.js";

const GOOD = {
  summary: "The patient sleeps badly.",
  riskScore: 75,
  riskReasons: ["Spoke about feeling unsafe"],
  plan: {
    goals: ["Feel safer at home"],
    patientTasks: ["Call 988 if unsafe"],
    careSteps: ["Follow up in one week"],
    nextAppointmentInDays: 7,
    warningSigns: ["Thoughts of self-harm"],
  },
};

const DEV = llmConfig({ OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "test-model", NODE_ENV: "development" });
const PROD = llmConfig({ OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "test-model", NODE_ENV: "production" });
const quiet = { warn() {}, error() {}, log() {} };

// A small fake database holding one analysis and its chat.
const makeWorld = ({ status = "queued", chatEndedBy = "doctor", settings = { riskThreshold: 70, mediumFrom: 40 }, currentPlan = null } = {}) => {
  const state = {
    analysis: { id: "a1", status, attempts: 0, updatedAt: new Date() },
    notifications: [],
    audits: [],
    alerts: [],
    sent: [],
  };
  const db = {
    sessionAnalysis: {
      updateMany: async ({ where, data }) => {
        const a = state.analysis;
        const allowed = where.OR
          ? where.OR.some((c) => c.status === a.status && (!c.updatedAt || a.updatedAt < c.updatedAt.lt))
          : !where.status || where.status === a.status;
        if (where.id !== a.id || !allowed) return { count: 0 };
        for (const [k, v] of Object.entries(data)) {
          a[k] = v && typeof v === "object" && "increment" in v ? (a[k] ?? 0) + v.increment : v;
        }
        return { count: 1 };
      },
      findUnique: async () => ({
        id: "a1",
        doctorId: "d1",
        patientId: "p1",
        booking: {
          id: "b1",
          chatEndedBy,
          assessment: { phq9Total: 21, phq9Label: "Severe", gad7Total: 6, gad7Label: "Mild", selfHarm: 1 },
          user: { name: "Lucia Fernwood", email: "lucia.f@example.com" },
          doctor: { userId: "u-doc", firstName: "Omar", lastName: "Bellweather", phoneNumber: "5550111", website: "", address: "", specialization: "Psychiatry" },
        },
      }),
    },
    chatMessage: {
      findMany: async () => [
        { senderRole: "patient", text: "Hi Dr Bellweather, it's Lucia. Email me at lucia.f@example.com" },
        { senderRole: "doctor", text: "Hello Lucia, how are you feeling?" },
      ],
    },
    settings: { findUnique: async () => settings },
    treatmentPlan: { findFirst: async () => currentPlan },
    notification: { create: async ({ data }) => state.notifications.push(data) },
    alert: { create: async ({ data }) => { const a = { id: `alert-${state.alerts.length + 1}`, ...data }; state.alerts.push(a); return a; } },
    $transaction: (ops) => Promise.all(ops),
  };
  const writeAudit = async (entry) => state.audits.push(entry);
  const sendAlert = async (alert, userId) => state.sent.push([alert.id, userId]);
  return { state, db, writeAudit, sendAlert };
};

const fakeLlm = (answer) => {
  const calls = [];
  const llm = async (prompt) => {
    calls.push(prompt);
    if (answer instanceof Error) throw answer;
    return { content: typeof answer === "string" ? answer : JSON.stringify(answer), model: "test-model" };
  };
  return { llm, calls };
};

test("happy path: summary saved, level from the threshold, doctor told, audit written", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  const { llm, calls } = fakeLlm(GOOD);
  const job = makeSessionAnalysisJob({ db, llm, config: DEV, writeAudit, sendAlert, log: quiet });

  const out = await job({ analysisId: "a1" }, { attempt: 1 });
  assert.equal(out.ready, true);
  assert.equal(out.riskLevel, "high");
  const a = state.analysis;
  assert.equal(a.status, "ready");
  assert.equal(a.summary, GOOD.summary);
  assert.deepEqual(a.planDraft, GOOD.plan);
  assert.equal(a.riskScore, 75);
  assert.equal(a.thresholdUsed, 70);
  assert.equal(a.medicationFlag, false);
  assert.equal(a.attempts, 1);
  assert.equal(calls.length, 1);
  assert.equal(state.notifications[0].type, "session-summary-ready");
  assert.equal(state.notifications[0].userId, "u-doc");
  const audit = state.audits[0];
  assert.equal(audit.action, "llm.session_analysis");
  assert.equal(audit.actorRole, "doctor");
  assert.equal(audit.actorId, "u-doc");
  assert.equal(audit.outcome, "ok");
  assert.ok(audit.redactions >= 4, `redactions ${audit.redactions}`);
});

test("no PHI reaches the AI", async () => {
  const { db, writeAudit, sendAlert } = makeWorld();
  const { llm, calls } = fakeLlm(GOOD);
  await makeSessionAnalysisJob({ db, llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  const sent = JSON.stringify(calls[0]);
  for (const phi of ["Lucia", "Fernwood", "lucia.f@example.com", "Bellweather", "Omar"]) {
    assert.ok(!sent.includes(phi), `PHI sent to the AI: ${phi}`);
  }
  assert.match(sent, /\[PATIENT_1\]/);
  assert.match(sent, /\[DOCTOR_1\]/);
  assert.match(sent, /\[EMAIL_1\]/);
  assert.ok(sent.includes("21 of 27, Severe"), "scores are sent");
});

test("the admin's threshold decides the level", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld({ settings: { riskThreshold: 80, mediumFrom: 40 } });
  await makeSessionAnalysisJob({ db, llm: fakeLlm(GOOD).llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  assert.equal(state.analysis.riskLevel, "medium");
  assert.equal(state.analysis.thresholdUsed, 80);
});

test("medication words in the plan set the flag", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  const withMeds = { ...GOOD, plan: { ...GOOD.plan, careSteps: ["Start sertraline 50mg"] } };
  await makeSessionAnalysisJob({ db, llm: fakeLlm(withMeds).llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  assert.equal(state.analysis.medicationFlag, true);
});

test("a bad answer before the last try: back to queued, and the queue retries", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  const job = makeSessionAnalysisJob({ db, llm: fakeLlm("not json").llm, config: DEV, writeAudit, sendAlert, log: quiet });
  await assert.rejects(() => job({ analysisId: "a1" }, { attempt: 1 }), /not valid JSON/);
  assert.equal(state.analysis.status, "queued");
  assert.equal(state.audits[0].outcome, "error");
  assert.equal(state.notifications.length, 0);
});

test("on the last try: failed, the doctor is told, no throw", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  const job = makeSessionAnalysisJob({ db, llm: fakeLlm(new Error("AI provider answered 500: oops")).llm, config: DEV, writeAudit, sendAlert, log: quiet });
  const out = await job({ analysisId: "a1" }, { attempt: 3 });
  assert.deepEqual(out, { failed: true });
  assert.equal(state.analysis.status, "failed");
  assert.equal(state.analysis.failReason, "The AI service did not answer correctly.");
  assert.equal(state.notifications[0].type, "session-summary-failed");
});

test("outside development without a BAA: failed at once, the AI is never called", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  const { llm, calls } = fakeLlm(GOOD);
  const out = await makeSessionAnalysisJob({ db, llm, config: PROD, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" }, { attempt: 1 });
  assert.deepEqual(out, { failed: true });
  assert.equal(calls.length, 0);
  assert.equal(state.analysis.status, "failed");
  assert.match(state.analysis.failReason, /no HIPAA agreement/);
  assert.equal(state.audits[0].outcome, "error");
});

test("an analysis that is already done is skipped", async () => {
  for (const status of ["ready", "failed", "reviewed"]) {
    const { db, writeAudit, sendAlert } = makeWorld({ status });
    const { llm, calls } = fakeLlm(GOOD);
    assert.deepEqual(await makeSessionAnalysisJob({ db, llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" }), { skipped: true }, status);
    assert.equal(calls.length, 0);
  }
});

test("when the timer ended the chat, the audit actor is 'system'", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld({ chatEndedBy: "timeout" });
  await makeSessionAnalysisJob({ db, llm: fakeLlm(GOOD).llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  assert.equal(state.audits[0].actorRole, "system");
  assert.equal(state.audits[0].actorId, undefined);
});

// ---- starting the analysis ----
test("start: one analysis per booking, due 24 hours after the chat ended", async () => {
  const created = [];
  const sent = [];
  const ended = new Date("2027-01-15T11:00:00Z");
  let existing = null;
  const db = {
    booking: { findUnique: async () => ({ userId: "p1", doctorId: "d1", chatEndedAt: ended, analysis: existing }) },
    sessionAnalysis: { create: async ({ data }) => { created.push(data); existing = { id: "a-new" }; return existing; } },
  };
  const start = makeStartAnalysis({ db, enqueue: async (n, p) => sent.push([n, p]), log: quiet });
  assert.equal(await start("b1"), "a-new");
  assert.equal(await start("b1"), "a-new", "a second call reuses the same analysis");
  // The job is handed to the queue in the background.
  await new Promise((r) => setImmediate(r));
  assert.equal(created.length, 1);
  assert.equal(created[0].reviewDueAt.toISOString(), "2027-01-16T11:00:00.000Z");
  assert.deepEqual(sent[0], ["analysis.session", { analysisId: "a-new" }]);
});

test("start: answers without waiting for the queue", async () => {
  const db = {
    booking: { findUnique: async () => ({ userId: "p1", doctorId: "d1", chatEndedAt: new Date(), analysis: null }) },
    sessionAnalysis: { create: async () => ({ id: "a3" }) },
  };
  let release;
  const slowQueue = () => new Promise((r) => (release = r));
  const start = makeStartAnalysis({ db, enqueue: slowQueue, log: quiet });
  assert.equal(await start("b1"), "a3", "returned while the queue was still busy");
  release();
});

test("start: if the queue is down, the analysis is kept and nothing throws", async () => {
  const db = {
    booking: { findUnique: async () => ({ userId: "p1", doctorId: "d1", chatEndedAt: new Date(), analysis: null }) },
    sessionAnalysis: { create: async () => ({ id: "a2" }) },
  };
  const start = makeStartAnalysis({ db, enqueue: async () => { throw new Error("queue down"); }, log: quiet });
  assert.equal(await start("b1"), "a2");
});

test("the timer sends stuck analyses again and marks them queued", async () => {
  const updates = [];
  const sent = [];
  const db = {
    sessionAnalysis: {
      findMany: async () => [{ id: "s1" }, { id: "s2" }],
      updateMany: async (args) => { updates.push(args); return { count: 1 }; },
    },
  };
  const run = makeRequeueStuck({ db, enqueue: async (n, p) => sent.push(p.analysisId) });
  assert.deepEqual(await run(), { checked: 2, sent: 2 });
  assert.deepEqual(sent, ["s1", "s2"]);
  assert.equal(updates[0].data.status, "queued");
});

test("on a later visit the AI gets the current plan, with PHI removed", async () => {
  const currentPlan = {
    id: "plan-1", version: 1, nextAppointmentDate: new Date(), approvedAt: new Date(),
    goals: ["Lucia sleeps 7 hours"], careSteps: ["Dr Bellweather checks in weekly"], warningSigns: ["Feeling unsafe"],
    tasks: [{ text: "Call 646-555-0111 if unsafe" }],
  };
  const { state, db, writeAudit, sendAlert } = makeWorld({ currentPlan });
  const { llm, calls } = fakeLlm(GOOD);
  await makeSessionAnalysisJob({ db, llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  const sent = JSON.stringify(calls[0]);
  assert.ok(!sent.includes("first visit"), "the current plan is sent");
  assert.match(sent, /\[PATIENT_\d+\] sleeps 7 hours/);
  assert.match(sent, /\[DOCTOR_\d+\] checks in weekly/);
  assert.ok(!sent.includes("Lucia") && !sent.includes("Bellweather") && !sent.includes("646-555-0111"));
  assert.ok(state.audits[0].redactions >= 7, "plan redactions are counted too");
});

test("a high-risk result saves an alert with the result, then sends it to the doctor", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  const out = await makeSessionAnalysisJob({ db, llm: fakeLlm(GOOD).llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  assert.equal(out.riskLevel, "high");
  assert.equal(state.alerts.length, 1);
  const a = state.alerts[0];
  assert.equal(a.type, "high-risk");
  assert.equal(a.source, "session");
  assert.equal(a.refId, "a1");
  assert.equal(a.patientId, "p1");
  assert.equal(a.doctorId, "d1");
  assert.equal(a.status, "open");
  assert.deepEqual(state.sent, [[a.id, "u-doc"]]);
  assert.equal(out.alertId, a.id);
});

test("a low or medium result makes no alert", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  await makeSessionAnalysisJob({ db, llm: fakeLlm({ ...GOOD, riskScore: 30 }).llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  assert.equal(state.alerts.length, 0);
  assert.equal(state.sent.length, 0);
});

test("if sending fails after saving, the result and the alert stay saved", async () => {
  const { state, db, writeAudit } = makeWorld();
  const brokenSend = async () => { throw new Error("queue down"); };
  const out = await makeSessionAnalysisJob({ db, llm: fakeLlm(GOOD).llm, config: DEV, writeAudit, sendAlert: brokenSend, log: quiet })({ analysisId: "a1" });
  assert.equal(out.ready, true);
  assert.equal(state.analysis.status, "ready");
  assert.equal(state.alerts.length, 1);
});

test("the alert's 15 minutes count from when it is saved, not from the job start", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  const times = [new Date("2027-01-15T10:00:00Z"), new Date("2027-01-15T10:00:40Z")];
  const clock = () => times.shift() ?? new Date("2027-01-15T10:00:40Z");
  await makeSessionAnalysisJob({ db, llm: fakeLlm(GOOD).llm, config: DEV, writeAudit, sendAlert, log: quiet, clock })({ analysisId: "a1" });
  const a = state.alerts[0];
  assert.equal(a.createdAt.toISOString(), "2027-01-15T10:00:40.000Z");
  assert.equal(a.nextActionAt - a.createdAt, 15 * 60 * 1000);
});

test("the real details are put back in the AI's answer; a made-up tag stays", async () => {
  const { state, db, writeAudit, sendAlert } = makeWorld();
  // A fake AI that uses the tags it was given, and also makes one up.
  let sentTags = [];
  const llm = async (prompt) => {
    const sent = JSON.stringify(prompt);
    sentTags = [...new Set(sent.match(/\[[A-Z]+_\d+\]/g))];
    const patient = sentTags.find((t) => t.startsWith("[PATIENT_"));
    const email = sentTags.find((t) => t.startsWith("[EMAIL_"));
    const answer = {
      ...GOOD,
      summary: `${patient} slept badly and shared ${email}.`,
      plan: { ...GOOD.plan, patientTasks: ["If you feel unsafe, contact [PHONE] right away."] },
    };
    return { content: JSON.stringify(answer), model: "test-model" };
  };
  await makeSessionAnalysisJob({ db, llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  assert.ok(sentTags.length >= 3, "numbered tags were sent");
  assert.ok(!/\[[A-Z]+_\d+\]/.test(state.analysis.summary), `no numbered tag is saved: ${state.analysis.summary}`);
  assert.match(state.analysis.summary, /Lucia/);
  assert.match(state.analysis.summary, /lucia\.f@example\.com/);
  assert.deepEqual(state.analysis.planDraft.patientTasks, ["If you feel unsafe, contact [PHONE] right away."]);
});

test("the AI is told the crisis line and not to make up contact details", async () => {
  const { db, writeAudit, sendAlert } = makeWorld();
  const { llm, calls } = fakeLlm(GOOD);
  await makeSessionAnalysisJob({ db, llm, config: DEV, writeAudit, sendAlert, log: quiet })({ analysisId: "a1" });
  const system = calls[0][0].content;
  assert.match(system, /988/);
  assert.match(system, /Never make up a tag/);
});
