// Scores the PHQ-9 and GAD-7 questionnaires (spec story 1, FR-001).
//
// The server always scores in plain code. The LLM never makes a score.
//
// PHQ-9: 9 questions about depression. GAD-7: 7 questions about anxiety.
// Each answer is 0, 1, 2 or 3. The total is the sum.
// PHQ-9 question 9 is about self-harm. Its answer is returned as "selfHarm",
// so the safety rules in lib/risk.js can use it.

export const PHQ9_QUESTIONS = 9;
export const GAD7_QUESTIONS = 7;
export const MIN_ANSWER = 0;
export const MAX_ANSWER = 3;

// The standard score bands. Each band is [lowest total, label].
const PHQ9_BANDS = [
  [0, "Minimal"],
  [5, "Mild"],
  [10, "Moderate"],
  [15, "Moderately severe"],
  [20, "Severe"],
];
const GAD7_BANDS = [
  [0, "Minimal"],
  [5, "Mild"],
  [10, "Moderate"],
  [15, "Severe"],
];

// Thrown for bad answers. Controllers turn it into a 422 answer.
export class InvalidAnswersError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidAnswersError";
  }
}

// Checks the answers. Each must be a whole number from 0 to 3.
// Text such as "2" is refused: the client must send numbers.
const checkAnswers = (answers, count, name) => {
  if (!Array.isArray(answers)) {
    throw new InvalidAnswersError(`${name} answers must be a list.`);
  }
  if (answers.length !== count) {
    throw new InvalidAnswersError(
      `${name} needs exactly ${count} answers (got ${answers.length}).`
    );
  }
  answers.forEach((answer, i) => {
    if (!Number.isInteger(answer) || answer < MIN_ANSWER || answer > MAX_ANSWER) {
      throw new InvalidAnswersError(
        `${name} question ${i + 1} must be a whole number from ${MIN_ANSWER} to ${MAX_ANSWER}.`
      );
    }
  });
};

// The label of the highest band the total reaches.
const labelFor = (total, bands) => {
  let label = bands[0][1];
  for (const [lowest, bandLabel] of bands) {
    if (total >= lowest) label = bandLabel;
  }
  return label;
};

const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);

// PHQ-9: 9 answers in, { total (0-27), label, selfHarm (question 9) } out.
export const scorePhq9 = (answers) => {
  checkAnswers(answers, PHQ9_QUESTIONS, "PHQ-9");
  const total = sum(answers);
  return {
    total,
    label: labelFor(total, PHQ9_BANDS),
    selfHarm: answers[PHQ9_QUESTIONS - 1],
  };
};

// GAD-7: 7 answers in, { total (0-21), label } out.
export const scoreGad7 = (answers) => {
  checkAnswers(answers, GAD7_QUESTIONS, "GAD-7");
  const total = sum(answers);
  return { total, label: labelFor(total, GAD7_BANDS) };
};
