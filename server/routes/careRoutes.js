import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/requireRole.js";
import {
  submitAssessment,
  getCurrentAssessment,
  getBookingAssessment,
} from "../controllers/assessmentController.js";
import { getChatMessages } from "../controllers/chatController.js";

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

export default router;
