// The next visit (spec story 9, FR-022, task T19).
//
//   Follow-up: the doctor books the next visit with themselves.
//              It starts "approved". The patient is told.
//   Referral:  the doctor picks another doctor, but not the time.
//              It starts "pending", unconfirmed and with no time. The
//              patient picks the time when they confirm it (spec B16).
//              The new doctor sees it only after that.
//   Questions: PHQ-9 and GAD-7 must be less than 14 days old at the visit.
//              If the patient's answers will be too old, the booking has no
//              assessment until the patient fills them in again.
//
// Both kinds check that the doctor and the patient are free at the time.

import moment from "moment";
import { windowFromForm, InvalidTimeError } from "./appointmentTime.js";
import { NOTIFICATION_PATHS } from "./notificationPaths.js";
import { licenseExpired } from "./providerCheck.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE = ["pending", "approved"];
const MAX_DAYS_AHEAD = 365;

// Something the user must fix, or cannot do now. Controllers send "status".
export class NextVisitError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = "NextVisitError";
    this.status = status;
  }
}

const isId = (value) => UUID_PATTERN.test(String(value));

// The real start and end, from the form's "DD-MM-YYYY" and "HH:mm".
// Must be in the future and within a year.
export const readVisitTime = ({ date, time } = {}, now = new Date()) => {
  let window;
  try {
    window = windowFromForm(String(date ?? ""), String(time ?? ""));
  } catch (err) {
    if (err instanceof InvalidTimeError) throw new NextVisitError(err.message);
    throw err;
  }
  if (window.startAt <= now) throw new NextVisitError("Please pick a time in the future.");
  if (window.startAt - now > MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
    throw new NextVisitError("Please pick a time within the next year.");
  }
  // The old text fields, in the same format the old booking code saves.
  const legacy = {
    date: moment(date, "DD-MM-YYYY").toISOString(),
    time: moment(time, "HH:mm").toISOString(),
  };
  return { ...window, ...legacy };
};

// Is anything else booked for this doctor or this patient at that time?
// Only pending and approved bookings count. Two visits overlap if one
// starts before the other ends.
export const isSlotFree = async (db, { doctorId, patientId, startAt, endAt }) =>
  (await db.booking.count({
    where: {
      status: { in: ACTIVE },
      OR: [{ doctorId }, { userId: patientId }],
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
  })) === 0;

// The patient's newest assessment that is still valid at the visit, or null.
const assessmentValidAt = (db, patientId, startAt) =>
  db.assessment.findFirst({
    where: { patientId, validUntil: { gte: startAt } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

// The visit the doctor is booking from. Must be theirs and already over.
const loadSourceVisit = async (db, bookingId, doctorUserId) => {
  const source = isId(bookingId)
    ? await db.booking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          userId: true,
          status: true,
          doctorId: true,
          doctor: { select: { userId: true, firstName: true, lastName: true, licenseExpiresAt: true } },
        },
      })
    : null;
  if (!source) throw new NextVisitError("Booking not found.", 404);
  if (source.doctor.userId !== doctorUserId) {
    throw new NextVisitError("You can only book the next visit for your own patients.", 403);
  }
  if (!["completed", "missed"].includes(source.status)) {
    throw new NextVisitError("You can book the next visit once this visit is over.", 409);
  }
  const open = await db.booking.count({
    where: { status: { in: ACTIVE }, OR: [{ followUpOfId: source.id }, { referredFromId: source.id }] },
  });
  if (open > 0) throw new NextVisitError("A next visit is already booked from this appointment.", 409);
  return source;
};

// Saves the new booking and the patient's notification together. The
// time check runs inside the same transaction, at the strictest level, so
// two people cannot take the same time at once.
const saveVisit = async (db, { doctorId, patientId, when, data, notification }) => {
  try {
    return await db.$transaction(
      async (tx) => {
        if (!(await isSlotFree(tx, { doctorId, patientId, startAt: when.startAt, endAt: when.endAt }))) {
          throw new NextVisitError("That time is not free for the doctor or the patient. Please pick another time.", 409);
        }
        const assessment = await assessmentValidAt(tx, patientId, when.startAt);
        const booking = await tx.booking.create({
          data: {
            userId: patientId,
            doctorId,
            date: when.date,
            time: when.time,
            startAt: when.startAt,
            endAt: when.endAt,
            assessmentId: assessment?.id ?? null,
            ...data,
          },
          select: { id: true, status: true, startAt: true, endAt: true, assessmentId: true, referralConfirmed: true },
        });
        await tx.notification.create({ data: notification });
        return booking;
      },
      { isolationLevel: "Serializable" }
    );
  } catch (err) {
    // P2034: another booking for the same time won the race.
    if (err?.code === "P2034") throw new NextVisitError("That time was just taken. Please pick another time.", 409);
    throw err;
  }
};

const when = (startAt) => moment(startAt).format("DD-MM-YYYY [at] HH:mm");

// The doctor books the next visit with themselves. Starts approved.
export const bookFollowUp = async ({ db, bookingId, doctorUserId, body, clock = () => new Date() }) => {
  const source = await loadSourceVisit(db, bookingId, doctorUserId);
  // An expired license: no new bookings until the new date is entered (T27).
  if (licenseExpired(source.doctor, clock())) {
    throw new NextVisitError("Your license has expired. Please enter your new expiry date in your profile first.", 409);
  }
  const visit = readVisitTime(body, clock());
  return saveVisit(db, {
    doctorId: source.doctorId,
    patientId: source.userId,
    when: visit,
    data: { status: "approved", followUpOfId: source.id },
    notification: {
      userId: source.userId,
      type: "follow-up-booked",
      message: `Your doctor booked your next appointment for ${when(visit.startAt)}.`,
      onClickPath: NOTIFICATION_PATHS.PATIENT_APPOINTMENTS,
    },
  });
};

// The doctor refers the patient to another doctor. Starts pending,
// unconfirmed and with no time. Body: { doctorId }
export const referPatient = async ({ db, bookingId, doctorUserId, body, clock = () => new Date() }) => {
  const source = await loadSourceVisit(db, bookingId, doctorUserId);
  const target = isId(body?.doctorId)
    ? await db.doctor.findUnique({
        where: { id: body.doctorId },
        select: { id: true, userId: true, status: true, firstName: true, lastName: true, specialization: true, licenseExpiresAt: true },
      })
    : null;
  if (!target || target.status !== "approved") throw new NextVisitError("Please pick an approved doctor.", 422);
  if (licenseExpired(target, clock())) throw new NextVisitError("This doctor cannot take new bookings right now.", 422);
  if (target.id === source.doctorId) throw new NextVisitError("To see the patient yourself, book a follow-up.", 422);
  if (target.userId === source.userId) throw new NextVisitError("A patient cannot be referred to themselves.", 422);
  return db.$transaction(async (tx) => {
    const booking = await tx.booking.create({
      data: {
        userId: source.userId,
        doctorId: target.id,
        // No time yet. The old text fields cannot be empty in the table.
        date: "",
        time: "",
        startAt: null,
        endAt: null,
        assessmentId: null,
        status: "pending",
        referredFromId: source.id,
        referralConfirmed: false,
      },
      select: { id: true, status: true, startAt: true, endAt: true, assessmentId: true, referralConfirmed: true },
    });
    await tx.notification.create({
      data: {
        userId: source.userId,
        type: "referral-made",
        message: `Dr. ${source.doctor.firstName} ${source.doctor.lastName} referred you to Dr. ${target.firstName} ${target.lastName} (${target.specialization}). Please pick a time in your appointments.`,
        onClickPath: NOTIFICATION_PATHS.PATIENT_APPOINTMENTS,
      },
    });
    return booking;
  });
};

// A patient's own booking, still to come.
const loadOwnUpcoming = async (db, bookingId, patientId, now) => {
  const booking = isId(bookingId)
    ? await db.booking.findUnique({
        where: { id: bookingId },
        select: { id: true, userId: true, status: true, startAt: true, referralConfirmed: true, doctor: { select: { userId: true } } },
      })
    : null;
  // Same answer for "not found" and "not yours".
  if (!booking || booking.userId !== patientId) throw new NextVisitError("Booking not found.", 404);
  if (!ACTIVE.includes(booking.status) || !booking.startAt || booking.startAt <= now) {
    throw new NextVisitError("This appointment is no longer open.", 409);
  }
  return booking;
};

// The patient picks the time of a referral and confirms it (spec B16).
// Then the new doctor sees it as a normal pending request, and accepts
// or rejects it. Body: { date: "DD-MM-YYYY", time: "HH:mm" }
// A referral made before B16 already has a time: it confirms without one.
export const confirmReferral = async ({ db, bookingId, patientId, body, clock = () => new Date() }) => {
  const now = clock();
  const booking = isId(bookingId)
    ? await db.booking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          userId: true,
          status: true,
          startAt: true,
          doctorId: true,
          referralConfirmed: true,
          doctor: { select: { userId: true, licenseExpiresAt: true } },
        },
      })
    : null;
  // Same answer for "not found" and "not yours".
  if (!booking || booking.userId !== patientId) throw new NextVisitError("Booking not found.", 404);
  if (booking.referralConfirmed !== false || booking.status !== "pending") {
    throw new NextVisitError("There is no referral to confirm here.", 409);
  }
  if (licenseExpired(booking.doctor, now)) throw new NextVisitError("This doctor cannot take new bookings right now.", 409);

  const tellDoctor = (tx) =>
    tx.notification.create({
      data: {
        userId: booking.doctor.userId,
        type: "New-Booking-Request",
        message: "A new appointment booking request from a referred patient.",
        onClickPath: NOTIFICATION_PATHS.DOCTOR_APPOINTMENTS,
      },
    });

  // Made before B16, with a time already.
  if (booking.startAt) {
    if (booking.startAt <= now) throw new NextVisitError("This appointment is no longer open.", 409);
    return db.$transaction(async (tx) => {
      const { count } = await tx.booking.updateMany({
        where: { id: booking.id, referralConfirmed: false, status: "pending" },
        data: { referralConfirmed: true },
      });
      if (count === 0) throw new NextVisitError("There is no referral to confirm here.", 409);
      await tellDoctor(tx);
      return { id: booking.id, referralConfirmed: true, startAt: booking.startAt };
    });
  }

  // The patient picks the time now.
  const visit = readVisitTime(body, now);
  try {
    return await db.$transaction(
      async (tx) => {
        if (!(await isSlotFree(tx, { doctorId: booking.doctorId, patientId, startAt: visit.startAt, endAt: visit.endAt }))) {
          throw new NextVisitError("That time is not free for you or the doctor. Please pick another time.", 409);
        }
        const assessment = await assessmentValidAt(tx, patientId, visit.startAt);
        const { count } = await tx.booking.updateMany({
          where: { id: booking.id, referralConfirmed: false, status: "pending", startAt: null },
          data: {
            date: visit.date,
            time: visit.time,
            startAt: visit.startAt,
            endAt: visit.endAt,
            assessmentId: assessment?.id ?? null,
            referralConfirmed: true,
          },
        });
        if (count === 0) throw new NextVisitError("There is no referral to confirm here.", 409);
        await tellDoctor(tx);
        return { id: booking.id, referralConfirmed: true, startAt: visit.startAt };
      },
      { isolationLevel: "Serializable" }
    );
  } catch (err) {
    // P2034: another booking for the same time won the race.
    if (err?.code === "P2034") throw new NextVisitError("That time was just taken. Please pick another time.", 409);
    throw err;
  }
};

// The referring doctor cancels a referral that still waits for the
// patient's time (spec B17). It has no time, chat or answers yet, so it is
// deleted. The patient is told. Then the doctor can book again.
export const cancelReferral = async ({ db, bookingId, doctorUserId }) => {
  const booking = isId(bookingId)
    ? await db.booking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          userId: true,
          status: true,
          startAt: true,
          referralConfirmed: true,
          referredFrom: { select: { doctor: { select: { userId: true, firstName: true, lastName: true } } } },
        },
      })
    : null;
  // Same answer for "not found" and "not your referral".
  if (!booking || booking.referredFrom?.doctor?.userId !== doctorUserId) throw new NextVisitError("Referral not found.", 404);
  if (booking.status !== "pending" || booking.referralConfirmed !== false || booking.startAt) {
    throw new NextVisitError("This referral can no longer be cancelled. The patient has already picked a time.", 409);
  }
  const doctor = booking.referredFrom.doctor;
  return db.$transaction(async (tx) => {
    const { count } = await tx.booking.deleteMany({
      where: { id: booking.id, status: "pending", referralConfirmed: false, startAt: null },
    });
    if (count === 0) throw new NextVisitError("This referral can no longer be cancelled. The patient has already picked a time.", 409);
    await tx.notification.create({
      data: {
        userId: booking.userId,
        type: "referral-cancelled",
        message: `Dr. ${doctor.firstName} ${doctor.lastName} cancelled your referral. You do not need to pick a time for it.`,
        onClickPath: NOTIFICATION_PATHS.PATIENT_APPOINTMENTS,
      },
    });
    return { id: booking.id, cancelled: true };
  });
};

// The patient adds fresh answers to an upcoming booking. They must still
// be valid (less than 14 days old) at the visit.
export const attachAssessment = async ({ db, bookingId, patientId, assessmentId, clock = () => new Date() }) => {
  const booking = await loadOwnUpcoming(db, bookingId, patientId, clock());
  const assessment = isId(assessmentId)
    ? await db.assessment.findFirst({ where: { id: assessmentId, patientId }, select: { id: true, validUntil: true } })
    : null;
  if (!assessment) throw new NextVisitError("Please fill in the questions first.", 422);
  if (assessment.validUntil < booking.startAt) {
    throw new NextVisitError(
      `These answers will be too old by your visit. Please answer again from ${moment(booking.startAt).subtract(14, "days").format("DD-MM-YYYY")}.`,
      422
    );
  }
  await db.booking.update({ where: { id: booking.id }, data: { assessmentId: assessment.id } });
  return { id: booking.id, assessmentId: assessment.id };
};

// For the lists: does this booking need fresh answers before the visit?
export const needsQuestions = (booking, now = new Date()) =>
  ACTIVE.includes(booking.status) &&
  Boolean(booking.startAt) &&
  new Date(booking.startAt) > now &&
  (!booking.assessment || new Date(booking.assessment.validUntil) < new Date(booking.startAt));
