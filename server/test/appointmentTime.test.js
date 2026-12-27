import { test } from "node:test";
import assert from "node:assert/strict";
import moment from "moment";
import {
  appointmentMinutes,
  windowFromForm,
  windowFromStored,
  InvalidTimeError,
} from "../lib/appointmentTime.js";

test("appointments last 60 minutes by default", () => {
  assert.equal(appointmentMinutes({}), 60);
  assert.equal(appointmentMinutes({ APPOINTMENT_MINUTES: "45" }), 45);
});

test("a bad APPOINTMENT_MINUTES is refused", () => {
  assert.throws(() => appointmentMinutes({ APPOINTMENT_MINUTES: "0" }), /5 to 240/);
  assert.throws(() => appointmentMinutes({ APPOINTMENT_MINUTES: "abc" }), /5 to 240/);
});

test("the form's date and time become a real start, and end 60 minutes later", () => {
  const { startAt, endAt } = windowFromForm("15-01-2027", "10:00", 60);
  const local = moment(startAt);
  assert.equal(local.format("YYYY-MM-DD HH:mm"), "2027-01-15 10:00");
  assert.equal(endAt - startAt, 60 * 60 * 1000);
});

test("dates and times that do not exist are refused", () => {
  for (const [date, time] of [
    ["32-01-2027", "10:00"],
    ["15-13-2027", "10:00"],
    ["15-01-2027", "25:00"],
    ["2027-01-15", "10:00"],
    ["15-01-2027", "10am"],
    [undefined, "10:00"],
  ]) {
    assert.throws(() => windowFromForm(date, time, 60), InvalidTimeError, `${date} ${time}`);
  }
});

test("old stored values give the same start as the form did", () => {
  // This is how the booking route saves date and time (same as before).
  const dateIso = moment("15-01-2027", "DD-MM-YYYY").toISOString();
  const timeIso = moment("10:00", "HH:mm").toISOString(); // carries today's date
  const fromStored = windowFromStored(dateIso, timeIso, 60);
  const fromForm = windowFromForm("15-01-2027", "10:00", 60);
  assert.equal(fromStored.startAt.getTime(), fromForm.startAt.getTime());
  assert.equal(fromStored.endAt.getTime(), fromForm.endAt.getTime());
});

test("old stored values that cannot be read are refused", () => {
  assert.throws(() => windowFromStored("not a date", "2026-01-01T10:00:00.000Z", 60), InvalidTimeError);
});
