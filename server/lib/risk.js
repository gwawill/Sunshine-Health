// Safety rules (spec story 2 and 8, FR-003, FR-004, rule A2).
//
// These rules are plain code. The LLM never decides them.
// The self-harm rule is fixed here on purpose. It is NOT read from
// Settings, so nobody can turn it off, not even the admin.
//
// "reasons" are short codes, never patient text, so they are safe to log.

// Fixed rules. Object.freeze stops other code changing them at run time.
export const RULES = Object.freeze({
  // Any self-harm answer above 0 is high risk. Always.
  SELF_HARM_ABOVE: 0,
  // A "Severe" score at booking is high risk.
  SEVERE_PHQ9_FROM: 20,
  SEVERE_GAD7_FROM: 15,
  // A weekly check-in mood of 1 (the lowest) is high risk.
  LOWEST_MOOD: 1,
});

// The admin can change these two in Settings (spec story 10).
export const DEFAULT_RISK_SETTINGS = Object.freeze({
  riskThreshold: 70,
  mediumFrom: 40,
});

// Thrown for bad input. A safety check must never guess.
export class InvalidRiskInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidRiskInputError";
  }
}

const requireWhole = (value, name, min, max) => {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new InvalidRiskInputError(
      `${name} must be a whole number from ${min} to ${max}.`
    );
  }
};

// Risk of a booking assessment (PHQ-9 + GAD-7).
export const assessmentRisk = ({ phq9Total, gad7Total, selfHarm } = {}) => {
  requireWhole(phq9Total, "phq9Total", 0, 27);
  requireWhole(gad7Total, "gad7Total", 0, 21);
  requireWhole(selfHarm, "selfHarm", 0, 3);

  const reasons = [];
  if (selfHarm > RULES.SELF_HARM_ABOVE) reasons.push("self-harm-answer");
  if (phq9Total >= RULES.SEVERE_PHQ9_FROM) reasons.push("severe-depression-score");
  if (gad7Total >= RULES.SEVERE_GAD7_FROM) reasons.push("severe-anxiety-score");
  return { highRisk: reasons.length > 0, reasons };
};

// Risk of a weekly check-in (mood 1-5 + the self-harm question).
export const checkInRisk = ({ mood, selfHarm } = {}) => {
  requireWhole(mood, "mood", 1, 5);
  requireWhole(selfHarm, "selfHarm", 0, 3);

  const reasons = [];
  if (selfHarm > RULES.SELF_HARM_ABOVE) reasons.push("self-harm-answer");
  if (mood === RULES.LOWEST_MOOD) reasons.push("very-low-mood");
  return { highRisk: reasons.length > 0, reasons };
};

// Checks the admin's settings. Used here and when the admin saves them.
export const checkRiskSettings = ({ riskThreshold, mediumFrom } = {}) => {
  requireWhole(riskThreshold, "riskThreshold", 1, 100);
  requireWhole(mediumFrom, "mediumFrom", 0, 99);
  if (mediumFrom >= riskThreshold) {
    throw new InvalidRiskInputError("mediumFrom must be below riskThreshold.");
  }
};

// Turns the LLM's risk score (0-100) into a level.
//   high:   score >= riskThreshold
//   medium: score >= mediumFrom
//   low:    below that
export const riskLevel = (score, settings = DEFAULT_RISK_SETTINGS) => {
  requireWhole(score, "score", 0, 100);
  checkRiskSettings(settings);
  if (score >= settings.riskThreshold) return "high";
  if (score >= settings.mediumFrom) return "medium";
  return "low";
};
