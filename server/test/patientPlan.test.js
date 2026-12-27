import { test } from "node:test";
import assert from "node:assert/strict";
import { readTickDay } from "../controllers/patientPlanController.js";

const NOW = new Date("2027-01-15T10:00:00Z");

test("today, yesterday and tomorrow (other time zones) are accepted", () => {
  for (const d of ["2027-01-15", "2027-01-14", "2027-01-16"]) {
    assert.equal(readTickDay(d, NOW)?.toISOString(), `${d}T00:00:00.000Z`, d);
  }
});

test("days further away, fake dates and bad input are refused", () => {
  for (const d of ["2027-01-13", "2027-01-20", "2027-02-30", "15-01-2027", "", null, 20270115]) {
    assert.equal(readTickDay(d, NOW), null, String(d));
  }
});
