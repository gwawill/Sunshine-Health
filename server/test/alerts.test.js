import { test } from "node:test";
import assert from "node:assert/strict";
import { newAlertData, makeSendAlert, canAcknowledge, acknowledge, FIRST_WAIT_MS } from "../lib/alerts.js";
import { mailConfig, mailReady, renderEmail, makeMailer, TEMPLATES } from "../lib/mailer.js";
import { makeSendEmailJob } from "../worker/jobs/sendEmail.js";

const NOW = new Date("2027-01-15T10:00:00Z");
const quiet = { error() {} };

test("a new alert is open, at the doctor stage, next look in 15 minutes", () => {
  const a = newAlertData({ type: "high-risk", source: "session", patientId: "p1", doctorId: "d1", refId: "a1" }, NOW);
  assert.equal(a.status, "open");
  assert.equal(a.stage, "doctor");
  assert.equal(a.nextActionAt - NOW, FIRST_WAIT_MS);
  assert.equal(FIRST_WAIT_MS, 15 * 60 * 1000);
});

const fakeSendDb = () => {
  const state = { notifications: [], sends: [] };
  return {
    state,
    db: {
      notification: { create: async ({ data }) => state.notifications.push(data) },
      alertSend: { create: async ({ data }) => state.sends.push(data) },
    },
  };
};

test("sending: in-app notification, email job with ids only, and a record of the send", async () => {
  const { state, db } = fakeSendDb();
  const jobs = [];
  const send = makeSendAlert({ db, enqueue: async (name, payload) => jobs.push([name, payload]), log: quiet });
  const channels = await send({ id: "al-1", type: "high-risk" }, "u-doc");
  assert.deepEqual(channels, ["inapp", "email"]);
  assert.equal(state.notifications[0].userId, "u-doc");
  assert.equal(state.notifications[0].onClickPath, "/alerts");
  assert.deepEqual(jobs, [["email.send", { userId: "u-doc", template: "alert" }]]);
  assert.deepEqual(state.sends, [{ alertId: "al-1", toUserId: "u-doc", channels: ["inapp", "email"] }]);
});

test("sending: if the email cannot be queued, the in-app one still goes, and nothing throws", async () => {
  const { state, db } = fakeSendDb();
  const send = makeSendAlert({ db, enqueue: async () => { throw new Error("queue down"); }, log: quiet });
  assert.deepEqual(await send({ id: "al-1", type: "high-risk" }, "u-doc"), ["inapp"]);
  assert.deepEqual(state.sends[0].channels, ["inapp"]);
});

test("only the alert's doctor or an admin can acknowledge", () => {
  const alert = { doctor: { userId: "u-doc" } };
  assert.equal(canAcknowledge(alert, { id: "u-doc", isAdmin: false }), true);
  assert.equal(canAcknowledge(alert, { id: "u-admin", isAdmin: true }), true);
  assert.equal(canAcknowledge(alert, { id: "u-other", isAdmin: false }), false);
  assert.equal(canAcknowledge(alert, null), false);
});

test("acknowledge works once", async () => {
  let status = "open";
  const db = { alert: { updateMany: async ({ where }) => (where.status === status ? ((status = "acknowledged"), { count: 1 }) : { count: 0 }) } };
  assert.equal(await acknowledge(db, "al-1", "u-doc", NOW), true);
  assert.equal(await acknowledge(db, "al-1", "u-doc", NOW), false);
});

// ---- email ----
test("the alert email has no patient details and no blanks to fill", () => {
  const { subject, text } = renderEmail("alert");
  assert.match(text, /Please log in/);
  for (const t of Object.values(TEMPLATES)) {
    assert.ok(!/\$\{|\{\{|%s/.test(t.subject + t.text), "no placeholders: nothing can be inserted");
  }
  assert.ok(!/score|PHQ|GAD|risk level|chat/i.test(subject + text), "no clinical words");
  assert.throws(() => renderEmail("nope"), /Unknown email template/);
});

test("email settings come from .env; without SMTP_HOST email is not ready", () => {
  assert.equal(mailReady(mailConfig({})), false);
  const c = mailConfig({ SMTP_HOST: "sandbox.smtp.example", SMTP_PORT: "2525", SMTP_USER: "u", SMTP_PASS: "p" });
  assert.equal(mailReady(c), true);
  assert.equal(c.port, 2525);
});

test("the mailer sends the fixed text to the given address", async () => {
  const sent = [];
  const mailer = makeMailer(mailConfig({ SMTP_HOST: "h" }), () => ({ sendMail: async (m) => sent.push(m) }));
  await mailer({ to: "doc@example.com", template: "alert" });
  assert.equal(sent[0].to, "doc@example.com");
  assert.equal(sent[0].text, TEMPLATES.alert.text);
});

test("without SMTP the mailer fails clearly (the queue retries, then keeps it)", async () => {
  await assert.rejects(() => makeMailer(mailConfig({}))({ to: "x@y.z", template: "alert" }), /not set up/);
});

test("the email job looks up the address itself", async () => {
  const sent = [];
  const db = { user: { findUnique: async ({ where }) => (where.id === "u1" ? { email: "doc@example.com" } : null) } };
  const job = makeSendEmailJob({ db, mailer: async (m) => sent.push(m) });
  assert.deepEqual(await job({ userId: "u1", template: "alert" }), { sent: true });
  assert.deepEqual(sent, [{ to: "doc@example.com", template: "alert" }]);
  assert.deepEqual(await job({ userId: "gone", template: "alert" }), { skipped: true });
});
