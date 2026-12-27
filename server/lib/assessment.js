// Assessment logic, shared by the assessment routes and (from T07) booking.
// Spec story 1 and 2, design 5.4 and 8.1.

import prisma from "./db.js";
import { scorePhq9, scoreGad7 } from "./scoring.js";
import { assessmentRisk } from "./risk.js";

// A patient can reuse an assessment for this many days (FR-002).
export const ASSESSMENT_VALID_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

// Answers in, everything to save out. Pure: no database, easy to test.
// Throws InvalidAnswersError for bad answers.
export const buildAssessment = ({ phq9, gad7 } = {}, now = new Date()) => {
  const phq9Result = scorePhq9(phq9);
  const gad7Result = scoreGad7(gad7);
  const risk = assessmentRisk({
    phq9Total: phq9Result.total,
    gad7Total: gad7Result.total,
    selfHarm: phq9Result.selfHarm,
  });

  return {
    data: {
      // Encrypted on save by lib/fieldCrypto.js.
      phq9Answers: phq9,
      gad7Answers: gad7,
      phq9Total: phq9Result.total,
      gad7Total: gad7Result.total,
      phq9Label: phq9Result.label,
      gad7Label: gad7Result.label,
      selfHarm: phq9Result.selfHarm,
      highRisk: risk.highRisk,
      validUntil: new Date(now.getTime() + ASSESSMENT_VALID_DAYS * DAY_MS),
    },
    // Short codes, e.g. "self-harm-answer". Not saved, only sent back.
    reasons: risk.reasons,
  };
};

// What the patient gets back. The answers themselves are not sent:
// the patient already knows them, and less health data travels.
export const publicAssessment = (row, reasons) => ({
  id: row.id,
  phq9Total: row.phq9Total,
  phq9Label: row.phq9Label,
  gad7Total: row.gad7Total,
  gad7Label: row.gad7Label,
  highRisk: row.highRisk,
  ...(reasons ? { reasons } : {}),
  validUntil: row.validUntil,
  createdAt: row.createdAt,
});

// What a doctor sees for a booking (spec story 3). Totals, labels, the
// self-harm answer and the risk flag. Never the raw answers.
// Use it as a Prisma "select", so the answers are not even read.
export const DOCTOR_SUMMARY_SELECT = {
  id: true,
  phq9Total: true,
  phq9Label: true,
  gad7Total: true,
  gad7Label: true,
  selfHarm: true,
  highRisk: true,
  createdAt: true,
};

// Scores and saves a new assessment for this patient.
export const createAssessment = async (patientId, answers, now = new Date()) => {
  const { data, reasons } = buildAssessment(answers, now);
  const row = await prisma.assessment.create({ data: { ...data, patientId } });
  return { row, reasons };
};

// The patient's newest assessment that is still valid, or null.
export const findCurrentAssessment = (patientId, now = new Date()) =>
  prisma.assessment.findFirst({
    where: { patientId, validUntil: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
