import { test } from "node:test";
import assert from "node:assert/strict";
import moment from "moment";
import { makeReferralTimers, referralReminders, referralDoctorNotices } from "../lib/referralTimers.js";
import { reviewPathOf } from "../lib/notificationPaths.js";

// Wednesday 13 Jan 2027, 10:00 server time.
const NOW = moment("2027-01-13T10:00:00").toDate();
const daysAgo = (n, hour = 11) => moment(NOW).subtract(n, "days").hour(hour).toDate();

// A small fake database that applies the filters these timers use.
const fakeDb = (bookings, notes = []) => {
  const state = { notes: [...notes] };
  const inRange = (value, r = {}) =>
    (!r.gte || value >= r.gte) && (!r.lt || value < r.lt) && (!r.lte || value <= r.lte);
  const db = {
    booking: {
      findMany: async ({ where }) =>
        bookings.filter(
          (b) =>
            b.status === where.status &&
            b.referralConfirmed === where.referralConfirmed &&
            (b.startAt ?? null) === where.startAt &&
            inRange(b.createdAt, where.createdAt)
        ),
    },
    notification: {
      findMany: async ({ where }) =>
        state.notes.filter((n) => n.type === where.type && where.userId.in.includes(n.userId) && n.createdAt >= where.createdAt.gte),
      createMany: async ({ data }) => {
        state.notes.push(...data);
        return { count: data.length };
      },
    },
  };
  return { db, state };
};

// A waiting referral, made "age" days ago.
const referral = (id, patient, age, more = {}) => ({
  id,
  userId: patient,
  status: "pending",
  referralConfirmed: false,
  startAt: null,
  createdAt: daysAgo(age),
  referredFrom: { analysis: { id: `an-${id}` }, doctor: { userId: "u-doc1" } },
  ...more,
});

test("a patient with a waiting referral gets one reminder a day, with no names", async () => {
  const { db, state } = fakeDb([referral("r1", "pat1", 2), referral("r2", "pat1", 3)]);
  assert.equal(await referralReminders({ db, now: NOW }), 1, "one per patient, not per referral");
  assert.equal(await referralReminders({ db, now: NOW }), 0, "not twice on the same day");
  const n = state.notes[0];
  assert.equal(n.type, "referral-reminder");
  assert.equal(n.onClickPath, "/appointments");
  assert.doesNotMatch(n.message, /Dr\./);
});

test("no reminder on the day it was made, after 7 days, or once a time is picked", async () => {
  const { db } = fakeDb([
    referral("today", "a", 0),
    referral("old", "b", 8),
    referral("picked", "c", 2, { startAt: daysAgo(-3), referralConfirmed: true }),
    referral("rejected", "d", 2, { status: "rejected" }),
  ]);
  assert.equal(await referralReminders({ db, now: NOW }), 0);
  // Day 7 still counts.
  assert.equal(await referralReminders({ db: fakeDb([referral("r7", "e", 7)]).db, now: NOW }), 1);
});

test("the referring doctor is told once, after 3 days, with a link to the review", async () => {
  const { db, state } = fakeDb([referral("r1", "pat1", 4), referral("young", "pat2", 2)]);
  assert.equal(await referralDoctorNotices({ db, now: NOW }), 1);
  const n = state.notes[0];
  assert.deepEqual(
    { userId: n.userId, type: n.type, data: n.data, onClickPath: n.onClickPath },
    { userId: "u-doc1", type: "referral-waiting", data: { bookingId: "r1" }, onClickPath: "/doctor/reviews/an-r1" }
  );
  assert.equal(await referralDoctorNotices({ db, now: NOW }), 0, "only once per referral");
});

test("the timer sends reminders only from 9:00; the doctor notice any time", async () => {
  const early = moment(NOW).hour(8).toDate();
  const run = makeReferralTimers({ db: fakeDb([referral("r1", "pat1", 4)]).db, clock: () => early, log: {} });
  assert.deepEqual(await run(), { reminders: 0, doctorNotices: 1 });
  const later = makeReferralTimers({ db: fakeDb([referral("r1", "pat1", 4)]).db, clock: () => NOW, log: {} });
  assert.deepEqual(await later(), { reminders: 1, doctorNotices: 1 });
});

test("the review link falls back to the list when there is no summary", () => {
  assert.equal(reviewPathOf("an-1"), "/doctor/reviews/an-1");
  assert.equal(reviewPathOf(undefined), "/doctor/reviews");
});
