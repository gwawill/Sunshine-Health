import prisma from "../lib/db.js";
import {
  createAssessment,
  findCurrentAssessment,
  publicAssessment,
  DOCTOR_SUMMARY_SELECT,
} from "../lib/assessment.js";
import { InvalidAnswersError } from "../lib/scoring.js";
import { logPatientView } from "../lib/viewLog.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

//************** SUBMIT AN ASSESSMENT (PHQ-9 + GAD-7) ***********/
// Body: { phq9: [9 numbers 0-3], gad7: [7 numbers 0-3] }
// The server scores it in code. No LLM call (FR-001, FR-006).
// The user always comes from the login token, never from the body.
export const submitAssessment = async (req, res) => {
  try {
    const { phq9, gad7 } = req.body;
    const { row, reasons } = await createAssessment(req.userId, { phq9, gad7 });

    return res.status(201).json({
      success: true,
      message: "Assessment saved.",
      data: publicAssessment(row, reasons),
    });
  } catch (err) {
    if (err instanceof InvalidAnswersError) {
      return res.status(422).json({
        success: false,
        message: err.message,
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** GET MY CURRENT ASSESSMENT ***********/
// The newest assessment from the last 14 days, or null.
// If null, the booking page shows the form (spec story 1).
export const getCurrentAssessment = async (req, res) => {
  try {
    const row = await findCurrentAssessment(req.userId);
    return res.status(200).json({
      success: true,
      data: row ? publicAssessment(row) : null,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};

//************** DOCTOR: THE ASSESSMENT OF ONE BOOKING ***********/
// Only the booked doctor may see it (FR-020). Gives the summary:
// totals, labels, self-harm answer, risk flag. Never the raw answers.
// data is null for a booking made before assessments existed.
export const getBookingAssessment = async (req, res) => {
  try {
    const bookingId = req.params.id;
    if (!UUID_PATTERN.test(String(bookingId))) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        userId: true,
        doctor: { select: { userId: true } },
        assessment: { select: DOCTOR_SUMMARY_SELECT },
      },
    });
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }
    if (booking.doctor.userId !== req.userId) {
      return res.status(403).json({
        success: false,
        message: "You can only see your own patients' check-ins.",
      });
    }

    //Who opened this patient's data (spec B13). Before the data is sent.
    await logPatientView({ actorId: req.userId, actorRole: "doctor", patientId: booking.userId, kind: "scores" });

    return res.status(200).json({
      success: true,
      data: booking.assessment ?? null,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error!",
      error: err.message,
    });
  }
};
