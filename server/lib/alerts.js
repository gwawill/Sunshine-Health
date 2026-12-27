// Safety alerts (spec story 7, rule A4, design 8.6, task T15).
//
// An alert is SAVED first, then SENT. It stays "open" until a person
// acknowledges it. If nobody does, the timers send it again and then tell
// the admin (task T16).
//
// Sending = an in-app notification + an email job. The email holds no
// patient details at all (lib/mailer.js).

import prisma from "./db.js";
import { publish } from "./queue.js";
import { NOTIFICATION_PATHS } from "./notificationPaths.js";

// How long each stage waits (FR-018, spec B9 decision 5). Minutes can be
// changed in .env, for example to 1 and 2 when testing.
//   ALERT_RESEND_MINUTES       15  not acknowledged: send to the doctor again
//   ALERT_ADMIN_MINUTES        30  still not: send to every admin
//   ALERT_ADMIN_REPEAT_MINUTES 15  then remind the admins this often
const minutes = (env, name, fallback) => {
  const value = Number(env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > 1440) {
    throw new Error(`${name} must be a whole number of minutes from 1 to 1440.`);
  }
  return value * 60 * 1000;
};
export const alertTiming = (env = process.env) => {
  const timing = {
    resendMs: minutes(env, "ALERT_RESEND_MINUTES", 15),
    adminMs: minutes(env, "ALERT_ADMIN_MINUTES", 30),
    adminRepeatMs: minutes(env, "ALERT_ADMIN_REPEAT_MINUTES", 15),
  };
  if (timing.adminMs <= timing.resendMs) {
    throw new Error("ALERT_ADMIN_MINUTES must be more than ALERT_RESEND_MINUTES.");
  }
  return timing;
};

// The default first wait, kept for older code and tests.
export const FIRST_WAIT_MS = 15 * 60 * 1000;

// What to save for a new alert for the doctor. Pure, so it is easy to test.
export const newAlertData = ({ type, source, patientId, doctorId, refId = null }, now = new Date(), timing = alertTiming()) => ({
  type,
  source,
  patientId,
  doctorId,
  refId,
  status: "open",
  stage: "doctor",
  nextActionAt: new Date(now.getTime() + timing.resendMs),
});

// The in-app messages. Short and calm; the details are inside the app.
const MESSAGES = {
  "high-risk": "High-risk alert: a patient may need help soon. Please review now.",
  "review-overdue": "A chat summary has waited more than 24 hours for review. Please check it.",
  disengaged: "A patient has missed two weekly check-ins in a row. Please check on them.",
};
const ADMIN_PREFIX = "Not acknowledged in time. ";

// The message for one send. Admins also learn that it was passed on to them.
export const alertMessage = (alert) =>
  (alert.stage === "admin" && alert.type !== "review-overdue" ? ADMIN_PREFIX : "") +
  (MESSAGES[alert.type] ?? "New alert. Please log in to see it.");

// Sends one alert to one person. Never throws: the alert is already saved,
// and the timers will send it again if this fails.
export const makeSendAlert = ({ db, enqueue, log = console }) => async (alert, toUserId) => {
  const channels = [];
  try {
    await db.notification.create({
      data: {
        userId: toUserId,
        type: `alert-${alert.type}`,
        message: alertMessage(alert),
        data: { alertId: alert.id },
        onClickPath: NOTIFICATION_PATHS.ALERTS,
      },
    });
    channels.push("inapp");
  } catch (err) {
    log.error(`[alerts] in-app notification for ${alert.id} failed: ${err.message}`);
  }
  try {
    // Only ids go in the job. The worker looks up the email address.
    await enqueue("email.send", { userId: toUserId, template: "alert" });
    channels.push("email");
  } catch (err) {
    log.error(`[alerts] email for ${alert.id} could not be queued: ${err.message}`);
  }
  if (channels.length > 0) {
    try {
      await db.alertSend.create({ data: { alertId: alert.id, toUserId, channels } });
    } catch (err) {
      log.error(`[alerts] could not record the send of ${alert.id}: ${err.message}`);
    }
  }
  return channels;
};

export const sendAlert = makeSendAlert({ db: prisma, enqueue: publish });

// Who may acknowledge: the alert's doctor, or an admin.
export const canAcknowledge = (alert, user) =>
  Boolean(user && (user.isAdmin || alert.doctor?.userId === user.id));

// Marks an open alert as acknowledged. Returns true if this call did it.
export const acknowledge = async (db, alertId, userId, now = new Date()) => {
  const { count } = await db.alert.updateMany({
    where: { id: alertId, status: "open" },
    data: { status: "acknowledged", acknowledgedById: userId, acknowledgedAt: now },
  });
  return count === 1;
};
