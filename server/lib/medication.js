// The plan must never contain medication (spec rule A2, FR-015).
// We tell the AI so, and we also check its plan for medication words.
// If any are found, the draft is flagged, so the doctor sees a warning.
//
// Only the plan is checked: it is what the patient will see. The summary
// may mention medicine the patient talked about, and the doctor should know.

const WORDS = [
  // general
  "medication", "medications", "medicine", "medicines", "drug", "drugs", "pill", "pills",
  "tablet", "tablets", "capsule", "capsules", "dose", "doses", "dosage", "mg", "milligram",
  "milligrams", "prescribe", "prescribed", "prescription", "prescriptions", "refill",
  // groups
  "antidepressant", "antidepressants", "ssri", "ssris", "snri", "snris", "benzodiazepine",
  "benzodiazepines", "antipsychotic", "antipsychotics", "stimulant", "stimulants",
  "sedative", "sedatives", "sleeping pill", "sleeping pills",
  // common names
  "sertraline", "zoloft", "fluoxetine", "prozac", "escitalopram", "lexapro", "citalopram",
  "paroxetine", "venlafaxine", "duloxetine", "bupropion", "wellbutrin", "mirtazapine",
  "trazodone", "quetiapine", "aripiprazole", "olanzapine", "risperidone", "lithium",
  "lamotrigine", "alprazolam", "xanax", "lorazepam", "ativan", "diazepam", "valium",
  "clonazepam", "klonopin", "zolpidem", "ambien", "hydroxyzine", "propranolol", "buspirone",
  "methylphenidate", "adderall", "melatonin",
];

const PATTERN = new RegExp(
  `(?<![\\p{L}])(?:${WORDS.map((w) => w.replace(/ /g, "\\s+")).join("|")})(?![\\p{L}])`,
  "iu"
);
// "50mg", "0.5 mg"
const DOSE = /\b\d+(?:\.\d+)?\s?mg\b/i;

// All text in a plan, as one list.
const planTexts = (plan) =>
  [plan?.goals, plan?.patientTasks, plan?.careSteps, plan?.warningSigns]
    .flat()
    .filter((t) => typeof t === "string");

// True if the plan mentions medication in any way.
export const planMentionsMedication = (plan) =>
  planTexts(plan).some((t) => PATTERN.test(t) || DOSE.test(t));
