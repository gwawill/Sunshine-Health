import { test } from "node:test";
import assert from "node:assert/strict";
import { findMissingEnv, checkEnv, SERVER_KEYS } from "../config/env.js";

test("finds no missing keys when all are set", () => {
  const env = { DATABASE_URL: "postgresql://x", JWT_SECRET: "secret" };
  assert.deepEqual(findMissingEnv(SERVER_KEYS, env), []);
});

test("finds a key that is not set", () => {
  const env = { DATABASE_URL: "postgresql://x" };
  assert.deepEqual(findMissingEnv(SERVER_KEYS, env), ["JWT_SECRET"]);
});

test("treats an empty or blank value as missing", () => {
  const env = { DATABASE_URL: "", JWT_SECRET: "   " };
  assert.deepEqual(findMissingEnv(SERVER_KEYS, env), [
    "DATABASE_URL",
    "JWT_SECRET",
  ]);
});

test("checkEnv passes when all keys are set", () => {
  const env = { DATABASE_URL: "postgresql://x", JWT_SECRET: "secret" };
  assert.doesNotThrow(() => checkEnv(SERVER_KEYS, env));
});

test("checkEnv names every missing key in one error", () => {
  assert.throws(() => checkEnv(SERVER_KEYS, {}), {
    message: /DATABASE_URL, JWT_SECRET/,
  });
});
