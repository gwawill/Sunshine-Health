// Alert timers and the review deadline (spec story 6 item 4 and story 7,
// FR-017, FR-018, rule A4, design 8.6, task T16). Run every minute by
// lib/timers.js.
//
// An open alert moves on by itself until someone acknowledges it:
//   stage "doctor"        after 15 min -> sent to the doctor again
//   stage "doctor-resent" at 30 min    -> sent to every admin
//   stage "admin"         every 15 min -> sent to every admin again
// A chat summary not reviewed 24 hours after the chat gets a
// "review-overdue" alert for the admins. Approving the review closes it.
//
// Only urgent alerts move on (ESCALATING_TYPES). A "disengaged" alert
// (task T18) is not an emergency: it waits on the doctor's Alerts page.
//
// Everything is stored in the database, so a restart loses nothing.
// Each change only matches the alert as it was, so two runs at the same
// time can never send the same step twice.

import prisma from "./db.js";
import { alertTiming, sendAlert as realSendAlert } from "./alerts.js";

export const ESCALATING_TYPES = Object.freeze(["high-risk", "review-overdue"]);

// What happens next for one due alert. Pure, so it is easy to test.
export const nextStep = (alert, now, timing) => {
  if (alert.stage === "doctor") {
    // The admin is told 30 minutes after the alert was made. If the server
    // was down past that time, as soon as possible.
    const adminAt = new Date(new Date(alert.createdAt).getTime() + timing.adminMs);
    return { stage: "doctor-resent", nextActionAt: adminAt > now ? adminAt : now, to: "doctor" };
  }
  // "doctor-resent" (first time to the admins) and "admin" (reminders)
  return { stage: "admin", nextActionAt: new Date(now.getTime() + timing.adminRepeatMs), to: "admins" };
};

const adminIds = async (db) =>
  (await db.user.findMany({ where: { isAdmin: true }, select: { id: true } })).map((u) => u.id);

// Moves every due open alert one step on, and sends it.
export const makeAlertTimers = ({ db, sendAlert, timing = alertTiming(), clock = () => new Date(), log = console }) =>
  async () => {
    const now = clock();
    const due = await db.alert.findMany({
      where: { status: "open", type: { in: [...ESCALATING_TYPES] }, nextActionAt: { lte: now } },
      orderBy: { nextActionAt: "asc" },
      take: 100,
      select: { id: true, type: true, stage: true, createdAt: true, nextActionAt: true, doctor: { select: { userId: true } } },
    });
    let moved = 0;
    let admins = null;
    for (const alert of due) {
      const step = nextStep(alert, now, timing);
      // Only if nobody changed it meanwhile (another run, or an acknowledge).
      // We match "still open, same stage, still due". Not the exact time:
      // the database keeps microseconds, JavaScript only milliseconds, so an
      // exact match can fail (found in the T16 test). Once a run moves it on,
      // the stage or time no longer matches, so it is never sent twice.
      const { count } = await db.alert.updateMany({
        where: { id: alert.id, status: "open", stage: alert.stage, nextActionAt: { lte: now } },
        data: { stage: step.stage, nextActionAt: step.nextActionAt },
      });
      if (count === 0) continue;
      moved++;
      const recipients = step.to === "doctor" ? [alert.doctor.userId] : (admins ??= await adminIds(db));
      if (recipients.length === 0) log.error(`[alerts] ${alert.id}: there is no admin to tell.`);
      for (const userId of recipients) await sendAlert({ ...alert, stage: step.stage }, userId);
    }
    return { due: due.length, moved };
  };

// Reviews more than 24 hours late: one "review-overdue" alert for the admins.
export const makeReviewDeadlines = ({ db, sendAlert, timing = alertTiming(), clock = () => new Date(), log = console }) =>
  async () => {
    const now = clock();
    const late = await db.sessionAnalysis.findMany({
      where: { status: { in: ["ready", "failed"] }, reviewDueAt: { lte: now }, overdueAlertSent: false },
      select: { id: true, patientId: true, doctorId: true },
      take: 50,
    });
    let alerted = 0;
    let admins = null;
    for (const analysis of late) {
      // Mark it and save the alert together, only once.
      const alert = await db.$transaction(async (tx) => {
        const { count } = await tx.sessionAnalysis.updateMany({
          where: { id: analysis.id, overdueAlertSent: false, status: { in: ["ready", "failed"] } },
          data: { overdueAlertSent: true },
        });
        if (count === 0) return null;
        return tx.alert.create({
          data: {
            type: "review-overdue",
            source: "system",
            patientId: analysis.patientId,
            doctorId: analysis.doctorId,
            refId: analysis.id,
            status: "open",
            stage: "admin",
            createdAt: now,
            nextActionAt: new Date(now.getTime() + timing.adminRepeatMs),
          },
        });
      });
      if (!alert) continue;
      alerted++;
      admins ??= await adminIds(db);
      if (admins.length === 0) log.error(`[alerts] review of ${analysis.id} is late, but there is no admin to tell.`);
      for (const userId of admins) await sendAlert(alert, userId);
    }
    return { late: late.length, alerted };
  };

export const runAlertTimers = makeAlertTimers({ db: prisma, sendAlert: realSendAlert });
export const runReviewDeadlines = makeReviewDeadlines({ db: prisma, sendAlert: realSendAlert });
