import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RULES,
  assessmentRisk,
  checkInRisk,
  riskLevel,
  checkRiskSettings,
  InvalidRiskInputError,
} from "../lib/risk.js";

// ---- Booking assessment ----
test("question 9 above 0 is always high risk, even with low totals", () => {
  for (const selfHarm of [1, 2, 3]) {
    const r = assessmentRisk({ phq9Total: selfHarm, gad7Total: 0, selfHarm });
    assert.equal(r.highRisk, true);
    assert.deepEqual(r.reasons, ["self-harm-answer"]);
  }
});

test("question 9 at 0 with mild scores is not high risk", () => {
  const r = assessmentRisk({ phq9Total: 9, gad7Total: 9, selfHarm: 0 });
  assert.equal(r.highRisk, false);
  assert.deepEqual(r.reasons, []);
});

test("PHQ-9 of 20 or more is high risk; 19 is not", () => {
  assert.equal(assessmentRisk({ phq9Total: 19, gad7Total: 0, selfHarm: 0 }).highRisk, false);
  const r = assessmentRisk({ phq9Total: 20, gad7Total: 0, selfHarm: 0 });
  assert.equal(r.highRisk, true);
  assert.deepEqual(r.reasons, ["severe-depression-score"]);
});

test("GAD-7 of 15 or more is high risk; 14 is not", () => {
  assert.equal(assessmentRisk({ phq9Total: 0, gad7Total: 14, selfHarm: 0 }).highRisk, false);
  const r = assessmentRisk({ phq9Total: 0, gad7Total: 15, selfHarm: 0 });
  assert.equal(r.highRisk, true);
  assert.deepEqual(r.reasons, ["severe-anxiety-score"]);
});

test("all reasons are listed when several rules match", () => {
  const r = assessmentRisk({ phq9Total: 27, gad7Total: 21, selfHarm: 3 });
  assert.deepEqual(r.reasons, [
    "self-harm-answer",
    "severe-depression-score",
    "severe-anxiety-score",
  ]);
});

test("bad assessment input is refused, never guessed", () => {
  const ok = { phq9Total: 5, gad7Total: 5, selfHarm: 0 };
  assert.throws(() => assessmentRisk({ ...ok, phq9Total: 28 }), InvalidRiskInputError);
  assert.throws(() => assessmentRisk({ ...ok, gad7Total: 22 }), InvalidRiskInputError);
  assert.throws(() => assessmentRisk({ ...ok, selfHarm: 4 }), InvalidRiskInputError);
  assert.throws(() => assessmentRisk({ ...ok, selfHarm: undefined }), InvalidRiskInputError);
  assert.throws(() => assessmentRisk(), InvalidRiskInputError);
});

// ---- Weekly check-in ----
test("mood 1 is high risk; mood 2 is not", () => {
  const low = checkInRisk({ mood: 1, selfHarm: 0 });
  assert.equal(low.highRisk, true);
  assert.deepEqual(low.reasons, ["very-low-mood"]);
  assert.equal(checkInRisk({ mood: 2, selfHarm: 0 }).highRisk, false);
});

test("a self-harm answer above 0 is high risk even with a good mood", () => {
  const r = checkInRisk({ mood: 5, selfHarm: 1 });
  assert.equal(r.highRisk, true);
  assert.deepEqual(r.reasons, ["self-harm-answer"]);
});

test("mood 1 with self-harm lists both reasons", () => {
  assert.deepEqual(checkInRisk({ mood: 1, selfHarm: 2 }).reasons, [
    "self-harm-answer",
    "very-low-mood",
  ]);
});

test("bad check-in input is refused", () => {
  assert.throws(() => checkInRisk({ mood: 0, selfHarm: 0 }), InvalidRiskInputError);
  assert.throws(() => checkInRisk({ mood: 6, selfHarm: 0 }), InvalidRiskInputError);
  assert.throws(() => checkInRisk({ mood: 3, selfHarm: 4 }), InvalidRiskInputError);
  assert.throws(() => checkInRisk({ mood: "3", selfHarm: 0 }), InvalidRiskInputError);
});

// ---- Risk level from the LLM score ----
test("default settings: below 40 low, 40-69 medium, 70+ high", () => {
  assert.equal(riskLevel(0), "low");
  assert.equal(riskLevel(39), "low");
  assert.equal(riskLevel(40), "medium");
  assert.equal(riskLevel(69), "medium");
  assert.equal(riskLevel(70), "high");
  assert.equal(riskLevel(100), "high");
});

test("the admin's threshold moves the high line", () => {
  const settings = { riskThreshold: 80, mediumFrom: 40 };
  assert.equal(riskLevel(79, settings), "medium");
  assert.equal(riskLevel(80, settings), "high");
});

test("bad scores and settings are refused", () => {
  assert.throws(() => riskLevel(101), InvalidRiskInputError);
  assert.throws(() => riskLevel(-1), InvalidRiskInputError);
  assert.throws(() => riskLevel(55.5), InvalidRiskInputError);
  assert.throws(() => riskLevel(50, { riskThreshold: 40, mediumFrom: 40 }), /mediumFrom must be below/);
  assert.throws(() => checkRiskSettings({ riskThreshold: 0, mediumFrom: 0 }), InvalidRiskInputError);
});

// ---- The self-harm rule cannot be changed ----
test("the fixed rules cannot be changed at run time", () => {
  assert.ok(Object.isFrozen(RULES));
  assert.throws(() => {
    "use strict";
    RULES.SELF_HARM_ABOVE = 3;
  }, TypeError);
  assert.equal(RULES.SELF_HARM_ABOVE, 0);
});

test("risk settings cannot weaken the self-harm rule", () => {
  // assessmentRisk reads no settings. Extra settings passed in are ignored.
  const sneaky = { phq9Total: 1, gad7Total: 0, selfHarm: 1, riskThreshold: 100, SELF_HARM_ABOVE: 3 };
  assert.equal(assessmentRisk(sneaky).highRisk, true);
});
