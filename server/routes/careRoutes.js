import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/requireRole.js";
import {
  submitAssessment,
  getCurrentAssessment,
  getBookingAssessment,
} from "../controllers/assessmentController.js";
import { getChatMessages } from "../controllers/chatController.js";
import { listAnalyses, getAnalysis, approveAnalysis } from "../controllers/reviewController.js";
import { getMyPlan, tickTask } from "../controllers/patientPlanController.js";
import { getCurrentCheckIn, postCheckIn } from "../controllers/checkInController.js";
import {
  postFollowUp,
  postReferral,
  postConfirmReferral,
  postCancelReferral,
  postBookingAssessment,
  getBookingPlan,
} from "../controllers/nextVisitController.js";
import { getPatientProgress } from "../controllers/progressController.js";

// New care routes (design 9.2). Every route needs a login.
// Each user only ever reads or writes their own records.
const router = express.Router();
router.use(authMiddleware);

//Submit a PHQ-9 + GAD-7 assessment
router.post("/assessments", submitAssessment);

//Get my assessment from the last 14 days, or null
router.get("/assessments/current", getCurrentAssessment);

//Doctor: the assessment summary of one of their bookings
router.get(
  "/bookings/:id/assessment",
  requireRole("doctor"),
  getBookingAssessment
);

//Chat history of one appointment (its patient or doctor only)
router.get("/chat/:bookingId/messages", getChatMessages);

//Doctor: chat summaries to review, one summary, and approve it
router.get("/analyses", requireRole("doctor"), listAnalyses);
router.get("/analyses/:id", requireRole("doctor"), getAnalysis);
router.post("/analyses/:id/review", requireRole("doctor"), approveAnalysis);

//Patient: my current plan, and tick a task for today
router.get("/plan", getMyPlan);
router.post("/plan/tasks/:taskId/done", tickTask);

//Patient: this week's check-in, and submit it
router.get("/checkins/current", getCurrentCheckIn);
router.post("/checkins", postCheckIn);

//The next visit (T19): follow-up, referral, confirm, fresh answers, plan
router.post("/bookings/:id/follow-up", requireRole("doctor"), postFollowUp);
router.post("/bookings/:id/referral", requireRole("doctor"), postReferral);
router.post("/referrals/:bookingId/confirm", postConfirmReferral);
router.post("/referrals/:bookingId/cancel", requireRole("doctor"), postCancelReferral);
router.post("/bookings/:id/assessment", postBookingAssessment);
router.get("/bookings/:id/plan", requireRole("doctor"), getBookingPlan);

//Doctor: one patient's progress (T21)
router.get("/patients/:patientId/progress", requireRole("doctor"), getPatientProgress);

export default router;
