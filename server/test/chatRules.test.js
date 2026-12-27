import { test } from "node:test";
import assert from "node:assert/strict";
import { chatRole, chatClosedReason, cleanMessage, MAX_MESSAGE_LENGTH } from "../lib/chatRules.js";

const START = new Date("2027-01-15T10:00:00Z");
const END = new Date("2027-01-15T11:00:00Z");
const BOOKING = {
  userId: "patient-1",
  doctor: { userId: "doctor-user-1" },
  status: "approved",
  startAt: START,
  endAt: END,
};
const DURING = new Date("2027-01-15T10:30:00Z");

test("the patient and the doctor get their role; anyone else gets none", () => {
  assert.equal(chatRole(BOOKING, "patient-1"), "patient");
  assert.equal(chatRole(BOOKING, "doctor-user-1"), "doctor");
  assert.equal(chatRole(BOOKING, "someone-else"), null);
  assert.equal(chatRole(BOOKING, undefined), null);
  assert.equal(chatRole(null, "patient-1"), null);
});

test("open during the booked time of an approved booking", () => {
  assert.equal(chatClosedReason(BOOKING, DURING), null);
  assert.equal(chatClosedReason(BOOKING, START), null, "open at the start minute");
});

test("closed before the start and from the end", () => {
  assert.match(chatClosedReason(BOOKING, new Date("2027-01-15T09:59:59Z")), /not open yet/);
  assert.match(chatClosedReason(BOOKING, END), /time is over/);
});

test("closed unless the booking is approved", () => {
  for (const status of ["pending", "rejected"]) {
    assert.match(chatClosedReason({ ...BOOKING, status }, DURING), /accepted appointment/, status);
  }
});

test("a finished chat says it has ended", () => {
  for (const status of ["completed", "missed"]) {
    assert.match(chatClosedReason({ ...BOOKING, status }, DURING), /has ended/, status);
  }
});

test("closed for an old booking with no set time", () => {
  assert.match(chatClosedReason({ ...BOOKING, startAt: null, endAt: null }, DURING), /no set time/);
});

test("messages are trimmed; empty, too long or non-text are refused", () => {
  assert.deepEqual(cleanMessage("  hello  "), { text: "hello" });
  assert.ok(cleanMessage("   ").error);
  assert.ok(cleanMessage(42).error);
  assert.ok(cleanMessage(undefined).error);
  assert.equal(cleanMessage("x".repeat(MAX_MESSAGE_LENGTH)).text.length, MAX_MESSAGE_LENGTH);
  assert.match(cleanMessage("x".repeat(MAX_MESSAGE_LENGTH + 1)).error, /at most/);
});
