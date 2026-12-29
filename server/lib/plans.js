// Care plans and the doctor's review (spec story 6, design 8.5, task T14).
//
// When the doctor approves a review:
//   - the analysis becomes "reviewed" (with the doctor's final summary
//     and the risk "right/wrong" mark),
//   - the old current plan becomes "replaced",
//   - a new plan version is saved as "approved", with its tasks,
//   - the patient is told "Your care plan is ready",
//   - any open high-risk alert about this chat is acknowledged: the
//     doctor's review counts as seeing it (spec story 6, item 5).
// All of it happens together, or none of it (one transaction).

import { z } from "zod";
import { planMentionsMedication } from "./medication.js";
import { findTags } from "./redact.js";
import { NOTIFICATION_PATHS } from "./notificationPaths.js";

// A list typed by the doctor: trimmed, empty lines dropped.
const list = z
  .array(z.string())
  .transform((items) => items.map((t) => t.trim()).filter(Boolean))
  .pipe(z.array(z.string().max(300, "Each line can have at most 300 characters.")).min(1, "Add at least one line.").max(10, "At most 10 lines."));

export const reviewSchema = z.object({
  summary: z.string().trim().min(1, "Please write a summary.").max(3000, "The summary can have at most 3000 characters."),
  plan: z.object({
    goals: list,
    patientTasks: list,
    careSteps: list,
    warningSigns: list,
  }),
  // "YYYY-MM-DD"
  nextAppointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Please pick the next appointment date."),
  riskMark: z.enum(["right", "wrong"]).nullable().optional(),
});

// Thrown for a review the doctor must fix. Controllers answer 422.
export class ReviewError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = "ReviewError";
    this.status = status;
  }
}

// Checks the doctor's review. Returns clean values, or throws ReviewError.
// analysis: { riskLevel } (null when the AI failed: then no risk mark)
export const checkReview = (body, analysis, now = new Date()) => {
  const parsed = reviewSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue.path.join(".");
    throw new ReviewError(where ? `${where}: ${issue.message}` : issue.message);
  }
  const review = parsed.data;

  // The next appointment: a real date, from today (UTC) up to one year ahead.
  // The website offers dates from the doctor's tomorrow, which is never
  // before today in UTC, so a doctor in any time zone is not refused.
  const next = new Date(`${review.nextAppointmentDate}T12:00:00Z`);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const inAYear = new Date(today.getTime() + 366 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(next.getTime()) || next.toISOString().slice(0, 10) !== review.nextAppointmentDate) {
    throw new ReviewError("nextAppointmentDate: Please pick a real date.");
  }
  if (next < today || next > inAYear) {
    throw new ReviewError("nextAppointmentDate: Pick a date from tomorrow up to one year ahead.");
  }

  // The AI gave a risk level: the doctor must say if it was right.
  if (analysis.riskLevel && !review.riskMark) {
    throw new ReviewError("riskMark: Please say if the risk level was right or wrong.");
  }

  // No tag like "[PHONE]" may reach the patient: the AI sometimes writes one
  // itself. The doctor must replace it with real text first.
  const tags = findTags({ summary: review.summary, plan: review.plan });
  if (tags.length > 0) {
    throw new ReviewError(`plan: Please replace ${tags.join(", ")} with real text before approving.`);
  }

  // Plans never contain medication (spec FR-015).
  if (planMentionsMedication(review.plan)) {
    throw new ReviewError("plan: Plans in this app cannot contain medication. Please remove it.");
  }

  return {
    summary: review.summary,
    plan: review.plan,
    nextAppointmentDate: next,
    riskMark: analysis.riskLevel ? review.riskMark : null,
  };
};

// The patient's current plan, in one simple shape (or null).
// until (optional, T28): the plan that was current just before that moment,
// for a doctor who no longer treats the patient. Older versions are "replaced".
export const currentPlanOf = async (db, patientId, until = null) => {
  const plan = await db.treatmentPlan.findFirst({
    where: until
      ? { patientId, status: { in: ["approved", "replaced"] }, approvedAt: { lt: until } }
      : { patientId, status: "approved" },
    orderBy: { version: "desc" },
    include: { tasks: { orderBy: { sortOrder: "asc" } } },
  });
  if (!plan) return null;
  return {
    id: plan.id,
    version: plan.version,
    goals: plan.goals,
    patientTasks: plan.tasks.map((t) => t.text),
    careSteps: plan.careSteps,
    warningSigns: plan.warningSigns,
    nextAppointmentDate: plan.nextAppointmentDate,
    approvedAt: plan.approvedAt,
  };
};

// Saves an approved review. Everything happens in one transaction.
// Returns { plan } or throws ReviewError (409 if it was already reviewed).
export const approveReview = async ({ db, analysis, doctorId, doctorUserId, review, clock = () => new Date() }) => {
  const now = clock();
  return db.$transaction(async (tx) => {
    // Only once: a second approve finds it no longer ready/failed.
    const done = await tx.sessionAnalysis.updateMany({
      where: { id: analysis.id, status: { in: ["ready", "failed"] } },
      data: {
        status: "reviewed",
        reviewSummary: review.summary,
        riskMark: review.riskMark,
        reviewedAt: now,
      },
    });
    if (done.count === 0) throw new ReviewError("This summary was already reviewed.", 409);

    await tx.treatmentPlan.updateMany({
      where: { patientId: analysis.patientId, status: "approved" },
      data: { status: "replaced" },
    });
    const last = await tx.treatmentPlan.findFirst({
      where: { patientId: analysis.patientId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const plan = await tx.treatmentPlan.create({
      data: {
        patientId: analysis.patientId,
        doctorId,
        version: (last?.version ?? 0) + 1,
        analysisId: analysis.id,
        goals: review.plan.goals,
        careSteps: review.plan.careSteps,
        warningSigns: review.plan.warningSigns,
        nextAppointmentDate: review.nextAppointmentDate,
        status: "approved",
        approvedAt: now,
      },
      select: { id: true, version: true },
    });
    // Each task is its own row (no nested writes while encryption is on).
    await tx.planTask.createMany({
      data: review.plan.patientTasks.map((text, i) => ({ planId: plan.id, text, sortOrder: i })),
    });
    await tx.notification.create({
      data: {
        userId: analysis.patientId,
        type: "plan-ready",
        message: "Your care plan is ready.",
        onClickPath: NOTIFICATION_PATHS.PATIENT_PLAN,
      },
    });
    // The review counts as acknowledging this chat's open alerts.
    const open = await tx.alert.findMany({
      where: { refId: analysis.id, status: "open" },
      select: { id: true },
    });
    if (open.length > 0) {
      await tx.alert.updateMany({
        where: { id: { in: open.map((a) => a.id) }, status: "open" },
        data: { status: "acknowledged", acknowledgedById: doctorUserId, acknowledgedAt: now },
      });
    }
    return { plan, acknowledgedAlertIds: open.map((a) => a.id) };
  });
};
