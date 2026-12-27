import { passwordProblem, validatePassword, PASSWORD_RULE_MESSAGE } from "./passwordRule";

// Same cases as server/test/password.test.js, so the two rules stay in step.

test("good passwords are accepted, symbols included", () => {
  for (const pw of ["secret123", "Passw0rd!", "abcdefg1", "1234567a", "Lange Straße 9", "Pa$$w0rd!#%&*()"]) {
    expect(passwordProblem(pw)).toBeNull();
  }
});

test("fewer than 8 characters is refused", () => {
  expect(passwordProblem("abc1234")).toBe(PASSWORD_RULE_MESSAGE);
  expect(passwordProblem("abcd1234")).toBeNull();
});

test("a letter and a number are both needed", () => {
  expect(passwordProblem("abcdefgh")).toBe(PASSWORD_RULE_MESSAGE);
  expect(passwordProblem("12345678")).toBe(PASSWORD_RULE_MESSAGE);
});

test("more than 72 bytes is refused", () => {
  expect(passwordProblem("a1" + "x".repeat(70))).toBeNull();
  expect(passwordProblem("a1" + "x".repeat(71))).toMatch(/too long/);
  expect(passwordProblem("1" + "é".repeat(36))).toMatch(/too long/);
});

test("the form validator passes empty values to the 'required' rule", async () => {
  await expect(validatePassword({}, "")).resolves.toBeUndefined();
  await expect(validatePassword({}, "short1")).rejects.toThrow(PASSWORD_RULE_MESSAGE);
  await expect(validatePassword({}, "longenough1")).resolves.toBeUndefined();
});
