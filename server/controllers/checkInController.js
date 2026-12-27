import prisma from "../lib/db.js";
import { sendAlert } from "../lib/alerts.js";
import { submitCheckIn, currentCheckIn, CheckInError } from "../lib/checkins.js";

const serverError = (res, err) =>
  res.status(500).json({ success: false, message: "Internal Server Error!", error: err.message });

//************** PATIENT: THIS WEEK'S CHECK-IN ***********/
export const getCurrentCheckIn = async (req, res) => {
  try {
    const data = await currentCheckIn({ db: prisma, patientId: req.userId });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return serverError(res, err);
  }
};

//************** PATIENT: SUBMIT THE WEEKLY CHECK-IN ***********/
// Body: { mood: 1-5, selfHarm: 0-3, note?: text }
// A high-risk answer: the patient sees the crisis line, the doctor is alerted.
export const postCheckIn = async (req, res) => {
  try {
    const { checkIn, reasons, alert, doctorUserId } = await submitCheckIn({ db: prisma, patientId: req.userId, body: req.body });
    // Saved first; now send. sendAlert never throws (the timers retry).
    if (alert) await sendAlert(alert, doctorUserId);
    return res.status(201).json({
      success: true,
      message: "Thank you for checking in.",
      data: { ...checkIn, reasons, doctorAlerted: Boolean(alert) },
    });
  } catch (err) {
    if (err instanceof CheckInError) {
      return res.status(err.status).json({ success: false, message: err.message });
    }
    return serverError(res, err);
  }
};
