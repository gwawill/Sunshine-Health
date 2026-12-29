import prisma from "../lib/db.js";
import { writeAudit } from "../lib/audit.js";
import { currentPlanOf } from "../lib/plans.js";
import { accessForPatient } from "../lib/careAccess.js";
import { logPatientView } from "../lib/viewLog.js";
import { DOCTOR_SUMMARY_SELECT } from "../lib/assessment.js";
import {
  bookFollowUp,
  referPatient,
  confirmReferral,
  cancelReferral,
  attachAssessment,
  NextVisitError,
} from "../lib/nextVisit.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sends a NextVisitError as its own status, anything else as 500.
const handle = (res, err) => {
  if (err instanceof NextVisitError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  return res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });
};

//************** DOCTOR: BOOK A FOLLOW-UP ***********/
// :id is the visit that is over. Body: { date: "DD-MM-YYYY", time: "HH:mm" }
export const postFollowUp = async (req, res) => {
  try {
    const booking = await bookFollowUp({ db: prisma, bookingId: req.params.id, doctorUserId: req.userId, body: req.body });
    await writeAudit({ actorId: req.userId, actorRole: "doctor", action: "booking.follow_up", targetType: "Booking", targetId: booking.id });
    return res.status(201).json({ success: true, message: "Follow-up booked. The patient has been told.", data: booking });
  } catch (err) {
    return handle(res, err);
  }
};

//************** DOCTOR: REFER TO ANOTHER DOCTOR ***********/
// Body: { doctorId }. The patient picks the time (spec B16).
export const postReferral = async (req, res) => {
  try {
    const booking = await referPatient({ db: prisma, bookingId: req.params.id, doctorUserId: req.userId, body: req.body });
    await writeAudit({ actorId: req.userId, actorRole: "doctor", action: "booking.referral", targetType: "Booking", targetId: booking.id });
    return res.status(201).json({
      success: true,
      message: "Referral made. The patient will pick a time and confirm it.",
      data: booking,
    });
  } catch (err) {
    return handle(res, err);
  }
};

//************** PATIENT: PICK THE TIME AND CONFIRM A REFERRAL ***********/
// Body: { date: "DD-MM-YYYY", time: "HH:mm" } (spec B16)
export const postConfirmReferral = async (req, res) => {
  try {
    const data = await confirmReferral({ db: prisma, bookingId: req.params.bookingId, patientId: req.userId, body: req.body });
    await writeAudit({ actorId: req.userId, actorRole: "patient", action: "booking.referral_confirm", targetType: "Booking", targetId: data.id });
    return res.status(200).json({ success: true, message: "Thank you. The new doctor will now see your request.", data });
  } catch (err) {
    return handle(res, err);
  }
};

//************** DOCTOR: CANCEL A WAITING REFERRAL ***********/
// Only the doctor who made it, only before the patient picks a time (spec B17).
export const postCancelReferral = async (req, res) => {
  try {
    const data = await cancelReferral({ db: prisma, bookingId: req.params.bookingId, doctorUserId: req.userId });
    await writeAudit({ actorId: req.userId, actorRole: "doctor", action: "booking.referral_cancel", targetType: "Booking", targetId: data.id });
    return res.status(200).json({ success: true, message: "Referral cancelled. The patient has been told.", data });
  } catch (err) {
    return handle(res, err);
  }
};

//************** PATIENT: FRESH ANSWERS FOR A BOOKING ***********/
// Body: { assessmentId } (made first with POST /care/assessments)
export const postBookingAssessment = async (req, res) => {
  try {
    const data = await attachAssessment({ db: prisma, bookingId: req.params.id, patientId: req.userId, assessmentId: req.body?.assessmentId });
    return res.status(200).json({ success: true, message: "Thank you. Your doctor will see your answers.", data });
  } catch (err) {
    return handle(res, err);
  }
};

//************** DOCTOR: THE PATIENT'S PLAN FOR ONE BOOKING ***********/
// The booked doctor (also a new doctor after a referral) sees the
// patient's current plan and the booking's scores (spec story 9, item 3).
export const getBookingPlan = async (req, res) => {
  try {
    const bookingId = req.params.id;
    const booking = UUID_PATTERN.test(String(bookingId))
      ? await prisma.booking.findUnique({
          where: { id: bookingId },
          select: {
            userId: true,
            doctorId: true,
            referralConfirmed: true,
            doctor: { select: { userId: true } },
            assessment: { select: DOCTOR_SUMMARY_SELECT },
          },
        })
      : null;
    // An unconfirmed referral is not the new doctor's yet.
    if (!booking || booking.doctor.userId !== req.userId || booking.referralConfirmed === false) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }
    //The booking's own scores are always the doctor's. The plan depends on
    //who they are for the patient now (spec B12): current doctor the current
    //plan, former doctor the plan from the end of their care, else none.
    const access = await accessForPatient(prisma, booking.doctorId, booking.userId);
    //Who opened this patient's data (spec B13). Before the data is sent.
    await logPatientView({ actorId: req.userId, actorRole: "doctor", patientId: booking.userId, kind: "plan" });
    const plan =
      access.kind === "current"
        ? await currentPlanOf(prisma, booking.userId)
        : access.kind === "former"
          ? await currentPlanOf(prisma, booking.userId, access.until)
          : null;
    return res.status(200).json({
      success: true,
      data: { plan, access: access.kind, shownUntil: access.until ?? null, assessment: booking.assessment ?? null },
    });
  } catch (err) {
    return handle(res, err);
  }
};
