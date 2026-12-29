// The doctor's view of a patient's progress (spec story 3 item 2,
// story 11, design 9.3, task T21).

import prisma from "../lib/db.js";
import { DOCTOR_SUMMARY_SELECT } from "../lib/assessment.js";
import { accessForPatient, shownAt } from "../lib/careAccess.js";
import { logPatientView } from "../lib/viewLog.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_POINTS = 50;

const dayString = (date) => new Date(date).toISOString().slice(0, 10);

// How often each task was ticked: in the last 7 days, and since the plan
// was approved. "now" is the server's today, or the end of a former
// doctor's care (T28): ticks after it are not counted.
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
    // Who may see what (spec B12): current doctor all, former doctor up to
    // the end of their care, a doctor who never treated the patient nothing.
    // Same answer for "no such patient" and "not your patient".
    const access =
      doctor && UUID_PATTERN.test(String(patientId)) ? await accessForPatient(prisma, doctor.id, patientId) : { kind: "never" };
    if (access.kind === "never") {
      return res.status(403).json({ success: false, message: "You are not this patient's doctor, so you cannot see their progress." });
    }
    const until = access.until; // null for the current doctor
    // Before the moment the other doctor's plan was approved.
    const upTo = until ? { createdAt: { lt: until } } : {};

    const [patient, assessments, checkIns, plan] = await Promise.all([
      prisma.user.findUnique({ where: { id: patientId }, select: { name: true } }),
      // Scores only, never the raw answers.
      prisma.assessment.findMany({ where: { patientId, ...upTo }, orderBy: { createdAt: "desc" }, take: MAX_POINTS, select: DOCTOR_SUMMARY_SELECT }),
      prisma.checkIn.findMany({
        where: { patientId, ...upTo },
        orderBy: { weekStart: "desc" },
        take: MAX_POINTS,
        select: { id: true, weekStart: true, mood: true, selfHarm: true, highRisk: true, note: true },
      }),
      prisma.treatmentPlan.findFirst({
        // A former doctor sees the plan that was current when their care ended.
        where: until ? { patientId, status: { in: ["approved", "replaced"] }, approvedAt: { lt: until } } : { patientId, status: "approved" },
        orderBy: { version: "desc" },
        select: { version: true, approvedAt: true, doctor: { select: { firstName: true, lastName: true } }, tasks: { orderBy: { sortOrder: "asc" }, select: { text: true, doneDates: true } } },
      }),
    ]);

    //Who opened this patient's data (spec B13). Before the data is sent.
    await logPatientView({ actorId: req.userId, actorRole: "doctor", patientId, kind: "progress" });

    return res.status(200).json({
      success: true,
      data: {
        patient: { id: patientId, name: patient?.name ?? "" },
        // Set for a former doctor: everything shown is up to this moment.
        shownUntil: until,
        // Oldest first, ready to draw.
        assessments: assessments.reverse(),
        checkIns: checkIns.reverse().map((c) => ({ ...c, weekStart: dayString(c.weekStart) })),
        plan: plan
          ? { version: plan.version, approvedAt: plan.approvedAt, doctor: plan.doctor, tasks: taskCompletion(plan, until ?? new Date()) }
          : null,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });
  }
};

// For the doctor's appointment list: the last few PHQ-9 / GAD-7 totals of
// each patient, oldest first. { [patientId]: [{ createdAt, phq9Total, gad7Total }] }
// access (T28): { [patientId]: { kind, until } }. A former doctor's trend
// stops at the end of their care; a doctor who never treated the patient
// gets none. Without it, everything is shown.
export const recentTrends = async (db, patientIds, points = 6, access = null) => {
  if (patientIds.length === 0) return {};
  const rows = await db.assessment.findMany({
    where: { patientId: { in: patientIds } },
    orderBy: { createdAt: "desc" },
    select: { patientId: true, createdAt: true, phq9Total: true, gad7Total: true },
  });
  const trends = {};
  for (const r of rows) {
    if (access && !(access[r.patientId] && shownAt(access[r.patientId], r.createdAt))) continue;
    const list = (trends[r.patientId] ??= []);
    if (list.length < points) list.push({ createdAt: r.createdAt, phq9Total: r.phq9Total, gad7Total: r.gad7Total });
  }
  for (const id of Object.keys(trends)) trends[id].reverse();
  return trends;
};
