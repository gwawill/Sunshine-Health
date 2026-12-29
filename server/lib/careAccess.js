// Who may see a patient's data (spec B12, item 1, task T28).
//
// Three kinds of doctor:
//   current  - sees everything, old and new.
//   former   - treated the patient before. Sees data dated before the end
//              of their care ("until"). "until" is the moment of the
//              other doctor's plan, so that plan itself is not shown.
//   never    - never treated the patient. Sees only the scores sent with
//              their own booking (that part is not decided here).
//
// A doctor's own records (their bookings, chats, reviews) are always theirs.
// This file only decides the patient's other data: score trend, check-ins,
// plans and task ticks.

// Statuses of a chat summary that still waits for the doctor's review.
const WAITING_REVIEW = ["queued", "processing", "ready", "failed"];
const OPEN_BOOKING = ["pending", "approved"];

// Pure: decides from plain facts, so it is easy to test.
//   plans:     the patient's plans (all versions): { doctorId, version, approvedAt }
//   bookings:  this doctor's bookings with the patient:
//              { status, endAt, chatEndedAt, referralConfirmed }
//   waitingReviews: how many of this doctor's summaries of the patient wait for review
// Returns { kind: "current" | "former" | "never", until: Date | null }.
export const decideAccess = ({ doctorId, plans = [], bookings = [], waitingReviews = 0 }, now = new Date()) => {
  const latest = plans.reduce((best, p) => (!best || p.version > best.version ? p : best), null);
  // An unconfirmed referral is not this doctor's yet.
  const counted = bookings.filter((b) => b.referralConfirmed !== false);
  // Old bookings from before T07 have no end time: they count as open.
  const open = counted.some((b) => OPEN_BOOKING.includes(b.status) && (!b.endAt || new Date(b.endAt) > now));

  if (latest?.doctorId === doctorId || open || waitingReviews > 0) return { kind: "current", until: null };

  // Treated = held a visit, or approved a plan.
  const careTimes = [
    ...counted.filter((b) => b.status === "completed").map((b) => b.chatEndedAt ?? b.endAt),
    ...plans.filter((p) => p.doctorId === doctorId).map((p) => p.approvedAt),
  ]
    .filter(Boolean)
    .map((d) => new Date(d));
  if (careTimes.length === 0) return { kind: "never", until: null };

  // Care ends when another doctor first approves a plan after this
  // doctor's last visit or plan.
  const lastCare = new Date(Math.max(...careTimes.map((d) => d.getTime())));
  const handOff = plans
    .filter((p) => p.doctorId !== doctorId && new Date(p.approvedAt) > lastCare)
    .map((p) => new Date(p.approvedAt))
    .sort((a, b) => a - b)[0];
  return { kind: "former", until: handOff ?? lastCare };
};

// Loads the facts for many patients at once (3 queries), then decides.
// Returns { [patientId]: { kind, until } }.
export const accessForPatients = async (db, doctorId, patientIds, now = new Date()) => {
  const ids = [...new Set(patientIds)];
  if (ids.length === 0) return {};
  const [plans, bookings, waiting] = await Promise.all([
    db.treatmentPlan.findMany({
      where: { patientId: { in: ids } },
      select: { patientId: true, doctorId: true, version: true, approvedAt: true },
    }),
    db.booking.findMany({
      where: { doctorId, userId: { in: ids } },
      select: { userId: true, status: true, endAt: true, chatEndedAt: true, referralConfirmed: true },
    }),
    db.sessionAnalysis.findMany({
      where: { doctorId, patientId: { in: ids }, status: { in: WAITING_REVIEW } },
      select: { patientId: true },
    }),
  ]);
  const result = {};
  for (const id of ids) {
    result[id] = decideAccess(
      {
        doctorId,
        plans: plans.filter((p) => p.patientId === id),
        bookings: bookings.filter((b) => b.userId === id),
        waitingReviews: waiting.filter((w) => w.patientId === id).length,
      },
      now
    );
  }
  return result;
};

// The same, for one patient.
export const accessForPatient = async (db, doctorId, patientId, now = new Date()) =>
  (await accessForPatients(db, doctorId, [patientId], now))[patientId];

// True if something dated "when" may be shown with this access.
export const shownAt = (access, when) =>
  access.kind === "current" || (access.kind === "former" && new Date(when) < access.until);
