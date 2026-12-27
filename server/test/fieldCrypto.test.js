import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { encryptValue, decryptValue, isEncrypted } from "../lib/crypto.js";
import {
  encryptArgs,
  decryptResult,
  fieldEncryption,
} from "../lib/fieldCrypto.js";

const KEY = crypto.randomBytes(32);
const enc = (v) => encryptValue(v, KEY);
const dec = (v) => decryptValue(v, KEY);

// A pretend model, only for these tests.
const FIELDS = { Note: ["text", "answers"] };
const NAMES = new Set(["text", "answers"]);

test("create encrypts only the marked fields", () => {
  const args = { data: { text: "private", answers: [1, 2], title: "plain" } };
  const out = encryptArgs("Note", "create", args, FIELDS, enc);
  assert.ok(isEncrypted(out.data.text));
  assert.ok(isEncrypted(out.data.answers));
  assert.equal(out.data.title, "plain");
  assert.equal(args.data.text, "private", "the caller's object is not changed");
});

test("null and missing values stay as they are", () => {
  const out = encryptArgs("Note", "update", { data: { text: null } }, FIELDS, enc);
  assert.equal(out.data.text, null);
});

test("createMany encrypts every row", () => {
  const out = encryptArgs("Note", "createMany", { data: [{ text: "a" }, { text: "b" }] }, FIELDS, enc);
  assert.ok(out.data.every((row) => isEncrypted(row.text)));
});

test("upsert encrypts both create and update", () => {
  const out = encryptArgs("Note", "upsert", { where: { id: "1" }, create: { text: "a" }, update: { text: "b" } }, FIELDS, enc);
  assert.ok(isEncrypted(out.create.text));
  assert.ok(isEncrypted(out.update.text));
});

test("reads and models without marked fields are left alone", () => {
  const findArgs = { where: { id: "1" } };
  assert.equal(encryptArgs("Note", "findUnique", findArgs, FIELDS, enc), findArgs);
  const userArgs = { data: { text: "not marked on User" } };
  assert.equal(encryptArgs("User", "create", userArgs, FIELDS, enc).data.text, "not marked on User");
});

test("with no marked fields at all, nothing changes", () => {
  const args = { data: { notes: { create: { text: "x" } } } };
  assert.equal(encryptArgs("User", "create", args, {}, enc), args);
});

test("a nested write is refused while encryption is on", () => {
  const args = { data: { name: "x", notes: { create: { text: "would skip encryption" } } } };
  assert.throws(() => encryptArgs("User", "create", args, FIELDS, enc), /Nested write on User.notes/);
});

test("a plain connect is still allowed", () => {
  const args = { data: { user: { connect: { id: "u1" } } } };
  assert.doesNotThrow(() => encryptArgs("Note", "create", args, FIELDS, enc));
});

test("results are decrypted, also inside included relations and lists", () => {
  const row = {
    id: "1",
    text: enc("private"),
    createdAt: new Date("2026-01-01"),
    owner: { name: "Pat", notes: [{ text: enc("nested") }] },
  };
  const out = decryptResult([row], NAMES, dec);
  assert.equal(out[0].text, "private");
  assert.equal(out[0].owner.notes[0].text, "nested");
  assert.ok(out[0].createdAt instanceof Date, "dates are kept as dates");
});

test("an unmarked field is never decrypted, even if it looks encrypted", () => {
  const looksEncrypted = enc("x");
  const out = decryptResult({ title: looksEncrypted }, NAMES, dec);
  assert.equal(out.title, looksEncrypted);
});

test("a marked field with plain old text is left as it is", () => {
  const out = decryptResult({ text: "old plain value" }, NAMES, dec);
  assert.equal(out.text, "old plain value");
});

test("the Prisma extension encrypts the query and decrypts the answer", async () => {
  const ext = fieldEncryption(FIELDS, enc, dec);
  let sentToDb;
  const result = await ext.query.$allModels.$allOperations({
    model: "Note",
    operation: "create",
    args: { data: { text: "hello" } },
    query: async (args) => {
      sentToDb = args;
      return { id: "1", ...args.data };
    },
  });
  assert.ok(isEncrypted(sentToDb.data.text), "the database only sees encrypted text");
  assert.equal(result.text, "hello", "the caller gets plain text back");
});
