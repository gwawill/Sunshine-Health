import { test } from "node:test";
import assert from "node:assert/strict";
import { findMissingEnv, checkEnv, SERVER_KEYS } from "../config/env.js";

const FULL_ENV = {
  DATABASE_URL: "postgresql://x",
  JWT_SECRET: "secret",
  DATA_ENCRYPTION_KEY: "key",
  RABBITMQ_URL: "amqps://x",
};

test("finds no missing keys when all are set", () => {
  assert.deepEqual(findMissingEnv(SERVER_KEYS, FULL_ENV), []);
});

test("finds a key that is not set", () => {
  const env = { ...FULL_ENV };
  delete env.JWT_SECRET;
  assert.deepEqual(findMissingEnv(SERVER_KEYS, env), ["JWT_SECRET"]);
});

test("treats an empty or blank value as missing", () => {
  const env = { ...FULL_ENV, DATABASE_URL: "", JWT_SECRET: "   " };
  assert.deepEqual(findMissingEnv(SERVER_KEYS, env), [
    "DATABASE_URL",
    "JWT_SECRET",
  ]);
});

test("the encryption key is required", () => {
  const env = { ...FULL_ENV };
  delete env.DATA_ENCRYPTION_KEY;
  assert.deepEqual(findMissingEnv(SERVER_KEYS, env), ["DATA_ENCRYPTION_KEY"]);
});

test("checkEnv passes when all keys are set", () => {
  assert.doesNotThrow(() => checkEnv(SERVER_KEYS, FULL_ENV));
});

test("checkEnv names every missing key in one error", () => {
  assert.throws(() => checkEnv(SERVER_KEYS, {}), {
    message: /DATABASE_URL, JWT_SECRET, DATA_ENCRYPTION_KEY, RABBITMQ_URL/,
  });
});
