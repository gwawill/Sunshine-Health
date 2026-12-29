// A referral that waits too long (spec B17, task T34). Run every minute by
// lib/timers.js. Times use the server's clock.
//
// A waiting referral: "pending", not confirmed, and no time picked yet
// (spec B16). Its age counts from when the doctor made it.
//
//   1. Patient reminder: from 9:00, one in-app reminder a day, on the
//      7 days after the referral was made. Then no more.
//   2. Doctor notice: 3 days after the referral, the referring doctor is
//      told once that the patient has not picked a time.
//
// Each one first looks for what it already sent, so it never sends twice.

import prisma from "./db.js";
import { NOTIFICATION_PATHS, reviewPathOf } from "./notificationPaths.js";
import { startOfToday, weekdayAndHour } from "./weeks.js";
import { REMINDER_HOUR } from "./engagement.js";

export const REMINDER_DAYS = 7;
export const DOCTOR_NOTICE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

// No names and no health details: notifications can show on a lock screen.
const PATIENT_TEXT = "You have a referral waiting. Please pick a time for it in your appointments.";
const DOCTOR_TEXT = "A patient you referred has not picked a time yet, 3 days later. You can cancel the referral and book a follow-up instead.";

const WAITING = { status: "pending", referralConfirmed: false, startAt: null };

// 1. One reminder a day to each patient with a referral made on one of the
// last 7 days (not today: the "referral made" note went out today).
export const referralReminders = async ({ db, now }) => {
  const today = startOfToday(now);
  const waiting = await db.booking.findMany({
    where: { ...WAITING, createdAt: { gte: new Date(today.getTime() - REMINDER_DAYS * DAY_MS), lt: today } },
    select: { userId: true },
  });
  const patientIds = [...new Set(waiting.map((b) => b.userId))];
  if (patientIds.length === 0) return 0;
  const sent = new Set(
    (
      await db.notification.findMany({
        where: { type: "referral-reminder", userId: { in: patientIds }, createdAt: { gte: today } },
        select: { userId: true },
      })
    ).map((n) => n.userId)
  );
  const due = patientIds.filter((id) => !sent.has(id));
  if (due.length === 0) return 0;
  const { count } = await db.notification.createMany({
    data: due.map((userId) => ({
      userId,
      type: "referral-reminder",
      message: PATIENT_TEXT,
      onClickPath: NOTIFICATION_PATHS.PATIENT_APPOINTMENTS,
      createdAt: now,
    })),
  });
  return count;
};

// 2. One notice to the referring doctor per referral, after 3 days.
// The referral's id is kept in the notification's data, to send it once.
export const referralDoctorNotices = async ({ db, now }) => {
  const waiting = await db.booking.findMany({
    where: { ...WAITING, createdAt: { lte: new Date(now.getTime() - DOCTOR_NOTICE_DAYS * DAY_MS) } },
    select: {
      id: true,
      createdAt: true,
      referredFrom: { select: { analysis: { select: { id: true } }, doctor: { select: { userId: true } } } },
    },
  });
  const withDoctor = waiting.filter((b) => b.referredFrom?.doctor?.userId);
  if (withDoctor.length === 0) return 0;
  const oldest = new Date(Math.min(...withDoctor.map((b) => b.createdAt.getTime())));
  const told = new Set(
    (
      await db.notification.findMany({
        where: {
          type: "referral-waiting",
          userId: { in: [...new Set(withDoctor.map((b) => b.referredFrom.doctor.userId))] },
          createdAt: { gte: oldest },
        },
        select: { data: true },
      })
    ).map((n) => n.data?.bookingId)
  );
  const due = withDoctor.filter((b) => !told.has(b.id));
  if (due.length === 0) return 0;
  const { count } = await db.notification.createMany({
    data: due.map((b) => ({
      userId: b.referredFrom.doctor.userId,
      type: "referral-waiting",
      message: DOCTOR_TEXT,
      data: { bookingId: b.id },
      onClickPath: reviewPathOf(b.referredFrom.analysis?.id),
      createdAt: now,
    })),
  });
  return count;
};

export const makeReferralTimers = ({ db, clock = () => new Date(), log = console }) =>
  async () => {
    const now = clock();
    const result = { reminders: 0, doctorNotices: 0 };
    if (weekdayAndHour(now).hour >= REMINDER_HOUR) result.reminders = await referralReminders({ db, now });
    result.doctorNotices = await referralDoctorNotices({ db, now });
    if (result.reminders + result.doctorNotices > 0) {
      log.info?.(`[referrals] ${result.reminders} reminder(s), ${result.doctorNotices} doctor notice(s) sent.`);
    }
    return result;
  };

export const runReferralTimers = makeReferralTimers({ db: prisma });
