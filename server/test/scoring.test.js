import { test } from "node:test";
import assert from "node:assert/strict";
import { scorePhq9, scoreGad7, InvalidAnswersError } from "../lib/scoring.js";

// Builds a list of answers that adds up to "total".
// Fills from the front with 3s, so question 9 stays 0 unless the total is high.
const answersFor = (total, count) => {
  const answers = [];
  let left = total;
  for (let i = 0; i < count; i++) {
    const a = Math.min(3, left);
    answers.push(a);
    left -= a;
  }
  assert.equal(left, 0, `total ${total} does not fit in ${count} answers`);
  return answers;
};

// ---- PHQ-9 label edges ----
const PHQ9_EDGES = [
  [0, "Minimal"],
  [4, "Minimal"],
  [5, "Mild"],
  [9, "Mild"],
  [10, "Moderate"],
  [14, "Moderate"],
  [15, "Moderately severe"],
  [19, "Moderately severe"],
  [20, "Severe"],
  [27, "Severe"],
];
for (const [total, label] of PHQ9_EDGES) {
  test(`PHQ-9 total ${total} is "${label}"`, () => {
    const result = scorePhq9(answersFor(total, 9));
    assert.equal(result.total, total);
    assert.equal(result.label, label);
  });
}

// ---- GAD-7 label edges ----
const GAD7_EDGES = [
  [0, "Minimal"],
  [4, "Minimal"],
  [5, "Mild"],
  [9, "Mild"],
  [10, "Moderate"],
  [14, "Moderate"],
  [15, "Severe"],
  [21, "Severe"],
];
for (const [total, label] of GAD7_EDGES) {
  test(`GAD-7 total ${total} is "${label}"`, () => {
    const result = scoreGad7(answersFor(total, 7));
    assert.equal(result.total, total);
    assert.equal(result.label, label);
  });
}

// ---- Question 9 ----
test("PHQ-9 returns question 9 as selfHarm", () => {
  assert.equal(scorePhq9([0, 0, 0, 0, 0, 0, 0, 0, 2]).selfHarm, 2);
  assert.equal(scorePhq9([3, 3, 3, 3, 3, 3, 3, 3, 0]).selfHarm, 0);
});

test("a low total can still carry a self-harm answer", () => {
  const result = scorePhq9([0, 0, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(result.total, 1);
  assert.equal(result.label, "Minimal");
  assert.equal(result.selfHarm, 1);
});

// ---- Bad input ----
const BAD_PHQ9 = [
  ["not a list", "3"],
  ["too few answers", [0, 0, 0, 0, 0, 0, 0, 0]],
  ["too many answers", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  ["an answer of 4", [0, 0, 0, 0, 4, 0, 0, 0, 0]],
  ["a negative answer", [0, 0, -1, 0, 0, 0, 0, 0, 0]],
  ["a half answer", [0, 0, 1.5, 0, 0, 0, 0, 0, 0]],
  ["text instead of a number", [0, "2", 0, 0, 0, 0, 0, 0, 0]],
  ["a missing answer", [0, null, 0, 0, 0, 0, 0, 0, 0]],
  ["nothing at all", undefined],
];
for (const [name, answers] of BAD_PHQ9) {
  test(`PHQ-9 refuses ${name}`, () => {
    assert.throws(() => scorePhq9(answers), InvalidAnswersError);
  });
}

test("GAD-7 refuses the wrong number of answers", () => {
  assert.throws(() => scoreGad7([0, 0, 0, 0, 0, 0]), /exactly 7 answers \(got 6\)/);
  assert.throws(() => scoreGad7(answersFor(0, 9)), InvalidAnswersError);
});

test("the error says which question is wrong", () => {
  assert.throws(
    () => scoreGad7([0, 0, 9, 0, 0, 0, 0]),
    /GAD-7 question 3 must be a whole number from 0 to 3/
  );
});
