import {
  createAssessment,
  findCurrentAssessment,
  publicAssessment,
} from "../lib/assessment.js";
import { InvalidAnswersError } from "../lib/scoring.js";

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
