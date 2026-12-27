import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  submitAssessment,
  getCurrentAssessment,
} from "../controllers/assessmentController.js";

// New care routes (design 9.2). Every route needs a login.
// Each user only ever reads or writes their own records.
const router = express.Router();
router.use(authMiddleware);

//Submit a PHQ-9 + GAD-7 assessment
router.post("/assessments", submitAssessment);

//Get my assessment from the last 14 days, or null
router.get("/assessments/current", getCurrentAssessment);

export default router;
