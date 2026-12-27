import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAssessment,
  publicAssessment,
  ASSESSMENT_VALID_DAYS,
  DOCTOR_SUMMARY_SELECT,
} from "../lib/assessment.js";
import { InvalidAnswersError } from "../lib/scoring.js";
import { ENCRYPTED_FIELDS } from "../lib/fieldCrypto.js";

const NOW = new Date("2026-12-27T10:00:00.000Z");
const CALM = { phq9: [1, 1, 0, 0, 1, 0, 0, 0, 0], gad7: [1, 0, 1, 0, 0, 0, 0] };

test("a calm assessment is scored and labelled in code", () => {
  const { data, reasons } = buildAssessment(CALM, NOW);
  assert.equal(data.phq9Total, 3);
  assert.equal(data.phq9Label, "Minimal");
  assert.equal(data.gad7Total, 2);
  assert.equal(data.gad7Label, "Minimal");
  assert.equal(data.selfHarm, 0);
  assert.equal(data.highRisk, false);
  assert.deepEqual(reasons, []);
});

test("it is valid for exactly 14 days", () => {
  const { data } = buildAssessment(CALM, NOW);
  assert.equal(ASSESSMENT_VALID_DAYS, 14);
  assert.equal(data.validUntil.toISOString(), "2027-01-10T10:00:00.000Z");
});

test("a self-harm answer makes it high risk, with the reason", () => {
  const { data, reasons } = buildAssessment(
    { ...CALM, phq9: [0, 0, 0, 0, 0, 0, 0, 0, 1] },
    NOW
  );
  assert.equal(data.selfHarm, 1);
  assert.equal(data.highRisk, true);
  assert.deepEqual(reasons, ["self-harm-answer"]);
});

test("a severe GAD-7 makes it high risk", () => {
  const { data, reasons } = buildAssessment(
    { ...CALM, gad7: [3, 3, 3, 3, 3, 0, 0] },
    NOW
  );
  assert.equal(data.gad7Total, 15);
  assert.equal(data.gad7Label, "Severe");
  assert.equal(data.highRisk, true);
  assert.deepEqual(reasons, ["severe-anxiety-score"]);
});

test("the raw answers are passed on, to be encrypted on save", () => {
  const { data } = buildAssessment(CALM, NOW);
  assert.deepEqual(data.phq9Answers, CALM.phq9);
  assert.deepEqual(data.gad7Answers, CALM.gad7);
  assert.deepEqual(ENCRYPTED_FIELDS.Assessment, ["phq9Answers", "gad7Answers"]);
});

test("bad or missing answers are refused", () => {
  assert.throws(() => buildAssessment({ phq9: CALM.phq9 }, NOW), InvalidAnswersError);
  assert.throws(() => buildAssessment({ gad7: CALM.gad7 }, NOW), InvalidAnswersError);
  assert.throws(() => buildAssessment({ ...CALM, gad7: [0, 0, 0] }, NOW), InvalidAnswersError);
  assert.throws(() => buildAssessment(undefined, NOW), InvalidAnswersError);
});

test("the public answer never includes the raw answers or the patient id", () => {
  const row = {
    id: "a1",
    patientId: "p1",
    phq9Answers: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    gad7Answers: [0, 0, 0, 0, 0, 0, 0],
    phq9Total: 0,
    phq9Label: "Minimal",
    gad7Total: 0,
    gad7Label: "Minimal",
    selfHarm: 0,
    highRisk: false,
    validUntil: NOW,
    createdAt: NOW,
  };
  const out = publicAssessment(row, []);
  assert.equal(out.phq9Answers, undefined);
  assert.equal(out.gad7Answers, undefined);
  assert.equal(out.patientId, undefined);
  assert.equal(out.selfHarm, undefined);
  assert.equal(out.id, "a1");
  assert.deepEqual(out.reasons, []);
});

test("reasons are only included when given", () => {
  const row = { id: "a1", phq9Total: 0, validUntil: NOW, createdAt: NOW };
  assert.equal("reasons" in publicAssessment(row), false);
});

test("the doctor summary never reads the raw answers", () => {
  assert.equal(DOCTOR_SUMMARY_SELECT.phq9Answers, undefined);
  assert.equal(DOCTOR_SUMMARY_SELECT.gad7Answers, undefined);
  assert.equal(DOCTOR_SUMMARY_SELECT.patientId, undefined);
  for (const field of ["phq9Total", "phq9Label", "gad7Total", "gad7Label", "selfHarm", "highRisk", "createdAt"]) {
    assert.equal(DOCTOR_SUMMARY_SELECT[field], true, field);
  }
});
