// The doctor's view of a patient's progress (spec story 3 item 2,
// story 11, design 9.3, task T21).

import prisma from "../lib/db.js";
import { DOCTOR_SUMMARY_SELECT } from "../lib/assessment.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_POINTS = 50;

const dayString = (date) => new Date(date).toISOString().slice(0, 10);

// The doctor may see a patient only if they have a booking with them.
// An unconfirmed referral does not count yet (task T19).
export const doctorSeesPatient = async (db, doctorId, patientId) =>
  (await db.booking.count({
    where: { doctorId, userId: patientId, OR: [{ referralConfirmed: null }, { referralConfirmed: true }] },
  })) > 0;

// How often each task was ticked: in the last 7 days, and since the plan
// was approved. "now" is the server's today.
export const taskCompletion = (plan, now = new Date()) => {
  const today = dayString(now);
  const weekAgo = dayString(new Date(now.getTime() - 6 * DAY_MS));
  const approvedDay = dayString(plan.approvedAt ?? now);
  const daysSince = Math.max(1, Math.round((Date.parse(today) - Date.parse(approvedDay)) / DAY_MS) + 1);
  return plan.tasks.map((t) => {
    const days = t.doneDates.map(dayString);
    return {
      text: t.text,
      lastSevenDays: days.filter((d) => d >= weekAgo && d <= today).length,
      sinceApproved: days.filter((d) => d >= approvedDay && d <= today).length,
      daysSinceApproved: daysSince,
    };
  });
};

//************** DOCTOR: ONE PATIENT'S PROGRESS ***********/
export const getPatientProgress = async (req, res) => {
  try {
    const { patientId } = req.params;
    const doctor = await prisma.doctor.findUnique({ where: { userId: req.userId }, select: { id: true } });
    // Same answer for "no such patient" and "not your patient".
    if (!doctor || !UUID_PATTERN.test(String(patientId)) || !(await doctorSeesPatient(prisma, doctor.id, patientId))) {
      return res.status(403).json({ success: false, message: "You can only see your own patients' progress." });
    }

    const [patient, assessments, checkIns, plan] = await Promise.all([
      prisma.user.findUnique({ where: { id: patientId }, select: { name: true } }),
      // Scores only, never the raw answers.
      prisma.assessment.findMany({ where: { patientId }, orderBy: { createdAt: "desc" }, take: MAX_POINTS, select: DOCTOR_SUMMARY_SELECT }),
      prisma.checkIn.findMany({
        where: { patientId },
        orderBy: { weekStart: "desc" },
        take: MAX_POINTS,
        select: { id: true, weekStart: true, mood: true, selfHarm: true, highRisk: true, note: true },
      }),
      prisma.treatmentPlan.findFirst({
        where: { patientId, status: "approved" },
        orderBy: { version: "desc" },
        select: { version: true, approvedAt: true, doctor: { select: { firstName: true, lastName: true } }, tasks: { orderBy: { sortOrder: "asc" }, select: { text: true, doneDates: true } } },
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        patient: { id: patientId, name: patient?.name ?? "" },
        // Oldest first, ready to draw.
        assessments: assessments.reverse(),
        checkIns: checkIns.reverse().map((c) => ({ ...c, weekStart: dayString(c.weekStart) })),
        plan: plan
          ? { version: plan.version, approvedAt: plan.approvedAt, doctor: plan.doctor, tasks: taskCompletion(plan) }
          : null,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });
  }
};

// For the doctor's appointment list: the last few PHQ-9 / GAD-7 totals of
// each patient, oldest first. { [patientId]: [{ createdAt, phq9Total, gad7Total }] }
export const recentTrends = async (db, patientIds, points = 6) => {
  if (patientIds.length === 0) return {};
  const rows = await db.assessment.findMany({
    where: { patientId: { in: patientIds } },
    orderBy: { createdAt: "desc" },
    select: { patientId: true, createdAt: true, phq9Total: true, gad7Total: true },
  });
  const trends = {};
  for (const r of rows) {
    const list = (trends[r.patientId] ??= []);
    if (list.length < points) list.push({ createdAt: r.createdAt, phq9Total: r.phq9Total, gad7Total: r.gad7Total });
  }
  for (const id of Object.keys(trends)) trends[id].reverse();
  return trends;
};
