import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import {
  loadKey,
  encrypt,
  decrypt,
  encryptValue,
  decryptValue,
  isEncrypted,
} from "../lib/crypto.js";

const KEY_B64 = crypto.randomBytes(32).toString("base64");
const KEY = loadKey({ DATA_ENCRYPTION_KEY: KEY_B64 });
const OTHER_KEY = crypto.randomBytes(32);

test("encrypt then decrypt gives the same text", () => {
  const text = "I have not slept well this week. Ünïcødé ✓";
  assert.equal(decrypt(encrypt(text, KEY), KEY), text);
});

test("empty text works", () => {
  assert.equal(decrypt(encrypt("", KEY), KEY), "");
});

test("the saved form is v1:iv:tag:data and hides the text", () => {
  const saved = encrypt("secret note", KEY);
  assert.match(saved, /^v1:/);
  assert.equal(saved.split(":").length, 4);
  assert.ok(!saved.includes("secret"));
  assert.ok(isEncrypted(saved));
});

test("the same text encrypts differently each time", () => {
  assert.notEqual(encrypt("same", KEY), encrypt("same", KEY));
});

test("a changed value fails to decrypt", () => {
  const saved = encrypt("do not change me", KEY);
  const [v, iv, tag, data] = saved.split(":");
  const bytes = Buffer.from(data, "base64");
  bytes[0] ^= 1; // flip one bit
  const changed = [v, iv, tag, bytes.toString("base64")].join(":");
  assert.throws(() => decrypt(changed, KEY), /value was changed or the key is wrong/);
});

test("a changed tag fails to decrypt", () => {
  const saved = encrypt("do not change me", KEY);
  const parts = saved.split(":");
  const tag = Buffer.from(parts[2], "base64");
  tag[0] ^= 1;
  parts[2] = tag.toString("base64");
  assert.throws(() => decrypt(parts.join(":"), KEY), /value was changed/);
});

test("the wrong key fails to decrypt", () => {
  assert.throws(() => decrypt(encrypt("hello", KEY), OTHER_KEY), /key is wrong/);
});

test("plain text is not treated as encrypted", () => {
  assert.equal(isEncrypted("hello"), false);
  assert.equal(isEncrypted("v1:abc"), false);
  assert.throws(() => decrypt("hello", KEY), /Not an encrypted value/);
});

test("lists and numbers survive a round trip", () => {
  const answers = [0, 1, 2, 3, 0, 1, 2, 3, 1];
  assert.deepEqual(decryptValue(encryptValue(answers, KEY), KEY), answers);
  const plan = { goals: ["Sleep 7 hours"], tasks: [] };
  assert.deepEqual(decryptValue(encryptValue(plan, KEY), KEY), plan);
});

test("a missing key stops start-up with a clear message", () => {
  assert.throws(() => loadKey({}), /DATA_ENCRYPTION_KEY is missing/);
  assert.throws(() => loadKey({ DATA_ENCRYPTION_KEY: "  " }), /missing/);
});

test("a key of the wrong size stops start-up", () => {
  const short = crypto.randomBytes(16).toString("base64");
  assert.throws(() => loadKey({ DATA_ENCRYPTION_KEY: short }), /must be 32 bytes/);
});
