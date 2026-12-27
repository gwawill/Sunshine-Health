// The weekly check-in (spec story 8, items 5-6, task T18).
//
// A patient with an approved plan answers once a week:
//   mood      1 (very low) to 5 (very good)
//   selfHarm  0 to 3 (the PHQ-9 question 9 wording)
//   note      optional, encrypted
// Mood 1 or self-harm above 0 is high risk (lib/risk.js). Then the check-in
// and an alert for the doctor are saved together, and the alert is sent.

import { checkInRisk, InvalidRiskInputError } from "./risk.js";
import { newAlertData } from "./alerts.js";
import { weekStartOf } from "./weeks.js";

export const MAX_NOTE_LENGTH = 500;

// Thrown for something the patient must fix, or cannot do now.
export class CheckInError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = "CheckInError";
    this.status = status;
  }
}

// Checks the answers. Returns clean values and the risk, or throws.
export const readCheckIn = (body) => {
  const { mood, selfHarm, note } = body ?? {};
  let risk;
  try {
    risk = checkInRisk({ mood, selfHarm });
  } catch (err) {
    if (err instanceof InvalidRiskInputError) {
      throw new CheckInError("Please choose your mood (1 to 5) and answer the safety question (0 to 3).");
    }
    throw err;
  }
  if (note !== undefined && note !== null && typeof note !== "string") {
    throw new CheckInError("The note must be text.");
  }
  const cleanNote = typeof note === "string" && note.trim() ? note.trim() : null;
  if (cleanNote && cleanNote.length > MAX_NOTE_LENGTH) {
    throw new CheckInError(`The note can have at most ${MAX_NOTE_LENGTH} characters.`);
  }
  return { mood, selfHarm, note: cleanNote, highRisk: risk.highRisk, reasons: risk.reasons };
};

// The patient's current plan (only patients with a plan check in).
const currentPlan = (db, patientId) =>
  db.treatmentPlan.findFirst({
    where: { patientId, status: "approved" },
    orderBy: { version: "desc" },
    select: { id: true, doctorId: true, doctor: { select: { userId: true } } },
  });

// Saves this week's check-in. A high-risk one gets its alert in the same
// transaction (rule A4). Returns { checkIn, reasons, alert, doctorUserId }.
export const submitCheckIn = async ({ db, patientId, body, clock = () => new Date() }) => {
  const answers = readCheckIn(body);
  const now = clock();
  const plan = await currentPlan(db, patientId);
  if (!plan) throw new CheckInError("You can check in once your doctor has approved your care plan.", 409);
  const weekStart = weekStartOf(now);

  try {
    const { checkIn, alert } = await db.$transaction(async (tx) => {
      const checkIn = await tx.checkIn.create({
        data: { patientId, planId: plan.id, weekStart, mood: answers.mood, selfHarm: answers.selfHarm, note: answers.note, highRisk: answers.highRisk, createdAt: now },
        select: { id: true, weekStart: true, mood: true, selfHarm: true, highRisk: true, createdAt: true },
      });
      const alert = answers.highRisk
        ? await tx.alert.create({
            data: { ...newAlertData({ type: "high-risk", source: "checkin", patientId, doctorId: plan.doctorId, refId: checkIn.id }, now), createdAt: now },
          })
        : null;
      return { checkIn, alert };
    });
    return { checkIn, reasons: answers.reasons, alert, doctorUserId: plan.doctor.userId };
  } catch (err) {
    // The (patientId, weekStart) pair is unique: one check-in per week.
    if (err?.code === "P2002") throw new CheckInError("You have already checked in this week. Thank you!", 409);
    throw err;
  }
};

// This week's check-in, or null. Also says if the patient can check in.
export const currentCheckIn = async ({ db, patientId, clock = () => new Date() }) => {
  const now = clock();
  const [checkIn, plan] = await Promise.all([
    db.checkIn.findUnique({
      where: { patientId_weekStart: { patientId, weekStart: weekStartOf(now) } },
      select: { id: true, mood: true, highRisk: true, createdAt: true },
    }),
    currentPlan(db, patientId),
  ]);
  return { checkIn, canCheckIn: Boolean(plan) && !checkIn };
};
