import prisma from "../lib/db.js";
import { writeAudit } from "../lib/audit.js";
import { DOCTOR_SUMMARY_SELECT } from "../lib/assessment.js";
import { logPatientView } from "../lib/viewLog.js";
import { checkReview, approveReview, currentPlanOf, ReviewError } from "../lib/plans.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const serverError = (res, err) =>
  res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });

// The doctor record of the logged-in doctor (requireRole has checked the role).
const myDoctorId = async (userId) =>
  (await prisma.doctor.findUnique({ where: { userId }, select: { id: true } }))?.id;

// One analysis, only if it belongs to this doctor. Same answer for
// "not found" and "not yours": no hints to strangers.
const NEXT_VISIT_SELECT = {
  id: true,
  status: true,
  startAt: true,
  referralConfirmed: true,
  doctor: { select: { firstName: true, lastName: true, specialization: true } },
};

const loadOwnAnalysis = async (req) => {
  const { id } = req.params;
  if (!UUID_PATTERN.test(String(id))) return null;
  const doctorId = await myDoctorId(req.userId);
  if (!doctorId) return null;
  const analysis = await prisma.sessionAnalysis.findUnique({
    where: { id },
    include: {
      booking: {
        select: {
          id: true,
          date: true,
          time: true,
          startAt: true,
          status: true,
          assessment: { select: DOCTOR_SUMMARY_SELECT },
          // The next visits booked from this one (T19).
          followUps: { select: NEXT_VISIT_SELECT },
          referrals: { select: NEXT_VISIT_SELECT },
        },
      },
      patient: { select: { id: true, name: true } },
      plans: { select: { id: true, version: true } },
    },
  });
  return analysis && analysis.doctorId === doctorId ? { analysis, doctorId } : null;
};

//************** DOCTOR: MY CHAT SUMMARIES ***********/
// Waiting ones first (ready or failed), then reviewed ones. No summary text
// here: it is shown on the review screen only.
export const listAnalyses = async (req, res) => {
  try {
    const doctorId = await myDoctorId(req.userId);
    const rows = doctorId
      ? await prisma.sessionAnalysis.findMany({
          where: { doctorId },
          orderBy: { createdAt: "desc" },
          take: 200,
          select: {
            id: true,
            status: true,
            riskLevel: true,
            medicationFlag: true,
            reviewDueAt: true,
            reviewedAt: true,
            createdAt: true,
            booking: { select: { id: true, startAt: true } },
            patient: { select: { name: true } },
          },
        })
      : [];
    // Waiting ones first, then reviewed ones. Inside each group the newest
    // is on top: the rows already come newest first, and sort keeps that.
    const order = { ready: 0, failed: 0, queued: 1, processing: 1, reviewed: 2 };
    rows.sort((a, b) => order[a.status] - order[b.status]);
    const now = new Date();
    return res.status(200).json({
      success: true,
      data: rows.map((r) => ({ ...r, overdue: r.status !== "reviewed" && r.reviewDueAt < now })),
    });
  } catch (err) {
    return serverError(res, err);
  }
};

//************** DOCTOR: ONE CHAT SUMMARY ***********/
export const getAnalysis = async (req, res) => {
  try {
    const own = await loadOwnAnalysis(req);
    if (!own) return res.status(404).json({ success: false, message: "Summary not found." });
    const a = own.analysis;
    //Who opened this patient's data (spec B13). Before the data is sent.
    await logPatientView({ actorId: req.userId, actorRole: "doctor", patientId: a.patientId, kind: "summary" });
    const approvedPlan = a.plans[0]
      ? await currentPlanOfVersion(a.patientId, a.plans[0].version)
      : null;
    return res.status(200).json({
      success: true,
      data: {
        id: a.id,
        status: a.status,
        failReason: a.failReason,
        summary: a.summary,
        riskScore: a.riskScore,
        riskReasons: a.riskReasons,
        riskLevel: a.riskLevel,
        thresholdUsed: a.thresholdUsed,
        planDraft: a.planDraft,
        medicationFlag: a.medicationFlag,
        reviewDueAt: a.reviewDueAt,
        overdue: a.status !== "reviewed" && a.reviewDueAt < new Date(),
        reviewSummary: a.reviewSummary,
        riskMark: a.riskMark,
        reviewedAt: a.reviewedAt,
        booking: { id: a.booking.id, startAt: a.booking.startAt, status: a.booking.status },
        nextVisits: [...a.booking.followUps.map((b) => ({ ...b, kind: "follow-up" })), ...a.booking.referrals.map((b) => ({ ...b, kind: "referral" }))],
        patient: { name: a.patient.name },
        assessment: a.booking.assessment,
        // The plan this review made (after approval), or the current plan
        // it will replace (before approval).
        approvedPlan,
        currentPlan: a.status === "reviewed" ? null : await currentPlanOf(prisma, a.patientId),
      },
    });
  } catch (err) {
    return serverError(res, err);
  }
};

// One plan version of a patient, in the same shape as currentPlanOf.
const currentPlanOfVersion = async (patientId, version) => {
  const plan = await prisma.treatmentPlan.findUnique({
    where: { patientId_version: { patientId, version } },
    include: { tasks: { orderBy: { sortOrder: "asc" } } },
  });
  return plan && {
    id: plan.id,
    version: plan.version,
    status: plan.status,
    goals: plan.goals,
    patientTasks: plan.tasks.map((t) => t.text),
    careSteps: plan.careSteps,
    warningSigns: plan.warningSigns,
    nextAppointmentDate: plan.nextAppointmentDate,
    approvedAt: plan.approvedAt,
  };
};

//************** DOCTOR: APPROVE A REVIEW ***********/
// Body: { summary, plan: { goals[], patientTasks[], careSteps[], warningSigns[] },
//         nextAppointmentDate: "YYYY-MM-DD", riskMark: "right" | "wrong" }
export const approveAnalysis = async (req, res) => {
  try {
    const own = await loadOwnAnalysis(req);
    if (!own) return res.status(404).json({ success: false, message: "Summary not found." });
    const { analysis, doctorId } = own;
    if (!["ready", "failed"].includes(analysis.status)) {
      const message = analysis.status === "reviewed" ? "This summary was already reviewed." : "The AI is still working on this summary.";
      return res.status(409).json({ success: false, message });
    }

    const review = checkReview(req.body, analysis);
    const { plan, acknowledgedAlertIds } = await approveReview({ db: prisma, analysis, doctorId, doctorUserId: req.userId, review });
    await writeAudit({
      actorId: req.userId,
      actorRole: "doctor",
      action: "plan.approve",
      targetType: "TreatmentPlan",
      targetId: plan.id,
    });
    for (const alertId of acknowledgedAlertIds) {
      await writeAudit({ actorId: req.userId, actorRole: "doctor", action: "alert.acknowledge", targetType: "Alert", targetId: alertId });
    }

    return res.status(201).json({
      success: true,
      message: "Approved. The patient has been told their plan is ready.",
      data: { planId: plan.id, version: plan.version },
    });
  } catch (err) {
    if (err instanceof ReviewError) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    return serverError(res, err);
  }
};
