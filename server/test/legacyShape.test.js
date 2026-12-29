import { test } from "node:test";
import assert from "node:assert/strict";
import {
  withId,
  legacyUser,
  legacyDoctor,
  adminDoctor,
  legacyBooking,
} from "../lib/legacyShape.js";

const user = {
  id: "u1",
  name: "Pat",
  email: "pat@example.com",
  password: "hash",
  isDoctor: false,
  isAdmin: false,
};

test("withId adds _id with the same value as id", () => {
  assert.deepEqual(withId({ id: "a", x: 1 }), { id: "a", x: 1, _id: "a" });
});

test("withId keeps null as null", () => {
  assert.equal(withId(null), null);
});

test("legacyUser never sends the password", () => {
  const out = legacyUser(user);
  assert.equal(out.password, undefined);
  assert.equal(out._id, "u1");
  assert.equal(out.name, "Pat");
});

test("legacyUser has no notification arrays when none are given", () => {
  const out = legacyUser(user);
  assert.equal(out.unSeenNotifications, undefined);
  assert.equal(out.seenNotifications, undefined);
});

test("legacyUser splits notifications into the two old arrays, newest first", () => {
  const notes = [
    { type: "b", message: "second", seen: false, createdAt: "2026-01-02", onClickPath: "/x", data: null },
    { type: "a", message: "first", seen: false, createdAt: "2026-01-01", onClickPath: null, data: { k: 1 } },
    { type: "c", message: "old", seen: true, createdAt: "2026-01-01", onClickPath: "/y", data: null },
  ];
  const out = legacyUser(user, notes);
  assert.deepEqual(out.unSeenNotifications, [
    { id: undefined, type: "b", message: "second", data: undefined, onClickPath: "/x" },
    { id: undefined, type: "a", message: "first", data: { k: 1 }, onClickPath: undefined },
  ]);
  assert.deepEqual(out.seenNotifications, [
    { id: undefined, type: "c", message: "old", data: undefined, onClickPath: "/y" },
  ]);
});

test("legacyUser gives empty arrays for an empty notification list", () => {
  const out = legacyUser(user, []);
  assert.deepEqual(out.unSeenNotifications, []);
  assert.deepEqual(out.seenNotifications, []);
});

test("legacyDoctor adds _id", () => {
  assert.equal(legacyDoctor({ id: "d1", firstName: "Ann" })._id, "d1");
});

test("legacyBooking builds doctorInfo and userInfo and hides the password", () => {
  const booking = {
    id: "b1",
    userId: "u1",
    doctorId: "d1",
    date: "2027-01-15",
    time: "10:00",
    status: "pending",
    doctor: { id: "d1", firstName: "Ann", lastName: "Lee" },
    user,
  };
  const out = legacyBooking(booking);
  assert.equal(out._id, "b1");
  assert.equal(out.doctorInfo._id, "d1");
  assert.equal(out.doctorInfo.firstName, "Ann");
  assert.equal(out.userInfo._id, "u1");
  assert.equal(out.userInfo.password, undefined);
  assert.equal(out.doctor, undefined);
  assert.equal(out.user, undefined);
});

test("legacyDoctor hides the NPI check details; adminDoctor keeps them (T27)", () => {
  const row = { id: "d1", npi: "1999999992", licenseState: "NY", npiCheck: "match", npiCheckNote: "ok", npiCheckedAt: new Date(), licenseWarnedFor: null };
  const pub = legacyDoctor(row);
  assert.equal(pub.npi, "1999999992", "the NPI itself is public");
  for (const key of ["npiCheck", "npiCheckNote", "npiCheckedAt", "licenseWarnedFor"]) assert.ok(!(key in pub), key);
  assert.equal(adminDoctor(row).npiCheck, "match");
  assert.equal(adminDoctor(row)._id, "d1");
});
