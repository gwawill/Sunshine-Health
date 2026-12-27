// Between visits (spec story 8, items 4-7, task T18). Run every minute by
// lib/timers.js. Times use the server's clock.
//
//   1. Task reminder: from 9:00, a patient whose tasks for today are not all
//      ticked gets one in-app reminder that day.
//   2. Check-in prompt: from Monday 9:00, a patient who has not checked in
//      this week gets one in-app prompt that week.
//   3. Stopped engaging: a patient who has had a plan for two full weeks and
//      missed both check-ins -> a "disengaged" alert for their doctor,
//      at most once a week. It does not go to the admins (lib/alertTimers.js).
//
// Each one first looks for what it already sent, so it never sends twice.

import prisma from "./db.js";
import { newAlertData, sendAlert as realSendAlert } from "./alerts.js";
import { NOTIFICATION_PATHS } from "./notificationPaths.js";
import { startOfToday, startOfWeek, todayString, weekStartOf, weekStartBefore, weekdayAndHour } from "./weeks.js";

export const REMINDER_HOUR = 9;

const MESSAGES = {
  "task-reminder": "A gentle reminder: you still have care plan tasks to tick off today.",
  "checkin-reminder": "It's time for your weekly check-in. It takes less than a minute.",
};

const dayString = (date) => new Date(date).toISOString().slice(0, 10);

// Patients with a current plan, with what we need from it.
const currentPlans = (db) =>
  db.treatmentPlan.findMany({
    where: { status: "approved" },
    select: { patientId: true, doctorId: true, tasks: { select: { doneDates: true } } },
  });

// Who already got a notification of this type since "since".
const alreadyNotified = async (db, type, userIds, since) =>
  new Set(
    (
      await db.notification.findMany({
        where: { type, userId: { in: userIds }, createdAt: { gte: since } },
        select: { userId: true },
      })
    ).map((n) => n.userId)
  );

const notifyAll = async (db, type, userIds, now) => {
  if (userIds.length === 0) return 0;
  const { count } = await db.notification.createMany({
    data: userIds.map((userId) => ({ userId, type, message: MESSAGES[type], onClickPath: NOTIFICATION_PATHS.PATIENT_PLAN, createdAt: now })),
  });
  return count;
};

// 1. One task reminder a day.
export const taskReminders = async ({ db, plans, now }) => {
  const today = todayString(now);
  const notDone = plans
    .filter((p) => p.tasks.some((t) => !t.doneDates.some((d) => dayString(d) === today)))
    .map((p) => p.patientId);
  if (notDone.length === 0) return 0;
  const sent = await alreadyNotified(db, "task-reminder", notDone, startOfToday(now));
  return notifyAll(db, "task-reminder", notDone.filter((id) => !sent.has(id)), now);
};

// 2. One check-in prompt a week.
export const checkInPrompts = async ({ db, plans, now }) => {
  const patientIds = plans.map((p) => p.patientId);
  if (patientIds.length === 0) return 0;
  const done = new Set(
    (
      await db.checkIn.findMany({
        where: { patientId: { in: patientIds }, weekStart: weekStartOf(now) },
        select: { patientId: true },
      })
    ).map((c) => c.patientId)
  );
  const missing = patientIds.filter((id) => !done.has(id));
  if (missing.length === 0) return 0;
  const sent = await alreadyNotified(db, "checkin-reminder", missing, startOfWeek(now));
  return notifyAll(db, "checkin-reminder", missing.filter((id) => !sent.has(id)), now);
};

// 3. Two missed check-ins in a row -> tell the doctor.
export const disengagement = async ({ db, plans, now, sendAlert, log = console }) => {
  const patientIds = plans.map((p) => p.patientId);
  if (patientIds.length === 0) return 0;
  // Only patients who had a plan for the whole of both weeks.
  const twoWeeksAgo = startOfWeek(now, 2);
  const firstPlans = await db.treatmentPlan.groupBy({
    by: ["patientId"],
    where: { patientId: { in: patientIds } },
    _min: { approvedAt: true },
  });
  const longEnough = new Set(firstPlans.filter((f) => f._min.approvedAt && f._min.approvedAt <= twoWeeksAgo).map((f) => f.patientId));
  if (longEnough.size === 0) return 0;

  const checkedIn = new Set(
    (
      await db.checkIn.findMany({
        where: { patientId: { in: [...longEnough] }, weekStart: { in: [weekStartBefore(now, 2), weekStartBefore(now, 1)] } },
        select: { patientId: true },
      })
    ).map((c) => c.patientId)
  );
  const missed = plans.filter((p) => longEnough.has(p.patientId) && !checkedIn.has(p.patientId));
  if (missed.length === 0) return 0;

  // At most one such alert per patient per week.
  const alerted = new Set(
    (
      await db.alert.findMany({
        where: { type: "disengaged", patientId: { in: missed.map((p) => p.patientId) }, createdAt: { gte: startOfWeek(now) } },
        select: { patientId: true },
      })
    ).map((a) => a.patientId)
  );
  let made = 0;
  for (const plan of missed.filter((p) => !alerted.has(p.patientId))) {
    const alert = await db.alert.create({
      data: { ...newAlertData({ type: "disengaged", source: "checkin", patientId: plan.patientId, doctorId: plan.doctorId }, now), createdAt: now },
      include: { doctor: { select: { userId: true } } },
    });
    made++;
    await sendAlert(alert, alert.doctor.userId);
  }
  if (made > 0) log.info?.(`[engagement] ${made} "stopped engaging" alert(s) sent.`);
  return made;
};

export const makeEngagement = ({ db, sendAlert, clock = () => new Date(), log = console }) =>
  async () => {
    const now = clock();
    const { weekday, hour } = weekdayAndHour(now);
    const plans = await currentPlans(db);
    const result = { taskReminders: 0, checkInPrompts: 0, disengaged: 0 };
    if (plans.length === 0) return result;
    if (hour >= REMINDER_HOUR) result.taskReminders = await taskReminders({ db, plans, now });
    // Monday from 9:00, or any later day of the week.
    if (weekday > 1 || hour >= REMINDER_HOUR) result.checkInPrompts = await checkInPrompts({ db, plans, now });
    result.disengaged = await disengagement({ db, plans, now, sendAlert, log });
    return result;
  };

export const runEngagement = makeEngagement({ db: prisma, sendAlert: realSendAlert });
