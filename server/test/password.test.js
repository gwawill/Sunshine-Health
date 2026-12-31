import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordProblem, PASSWORD_RULE_MESSAGE, hashPassword, passwordMatches } from "../lib/password.js";

test("good passwords are accepted", () => {
  for (const pw of ["secret123", "Passw0rd!", "abcdefg1", "1234567a", "Lange Straße 9", "p@ss w0rd ✓ ok"]) {
    assert.equal(passwordProblem(pw), null, pw);
  }
});

test("symbols are allowed", () => {
  assert.equal(passwordProblem("Pa$$w0rd!#%&*()"), null);
});

test("fewer than 8 characters is refused", () => {
  assert.equal(passwordProblem("abc1234"), PASSWORD_RULE_MESSAGE); // 7
  assert.equal(passwordProblem("abcd1234"), null); // 8
});

test("a letter and a number are both needed", () => {
  assert.equal(passwordProblem("abcdefgh"), PASSWORD_RULE_MESSAGE);
  assert.equal(passwordProblem("12345678"), PASSWORD_RULE_MESSAGE);
  assert.equal(passwordProblem("!!!!!!!!"), PASSWORD_RULE_MESSAGE);
});

test("more than 72 bytes is refused, because bcrypt would ignore the rest", () => {
  assert.equal(passwordProblem("a1" + "x".repeat(70)), null); // 72
  assert.match(passwordProblem("a1" + "x".repeat(71)), /too long/); // 73
  // Non-English letters take more than one byte each.
  assert.match(passwordProblem("1" + "é".repeat(36)), /too long/); // 73 bytes
});

test("missing or non-text passwords are refused", () => {
  for (const pw of [undefined, null, "", 12345678, ["abcd1234"], { pw: "abcd1234" }]) {
    assert.equal(passwordProblem(pw), "Please provide a password.", String(pw));
  }
});

// An account made with Google or Microsoft has no password (T36, spec B18).
test("passwordMatches: right, wrong, and an account with no password", async () => {
  const hash = await hashPassword("Strong123!");
  assert.equal(await passwordMatches("Strong123!", hash), true);
  assert.equal(await passwordMatches("Wrong123!", hash), false);
  assert.equal(await passwordMatches("Strong123!", null), false);
  assert.equal(await passwordMatches("Strong123!", ""), false);
  assert.equal(await passwordMatches(undefined, hash), false);
});
