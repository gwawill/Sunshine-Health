import { test } from "node:test";
import assert from "node:assert/strict";
import moment from "moment";
import { readVisitTime, needsQuestions, bookFollowUp, referPatient, confirmReferral, cancelReferral, attachAssessment, NextVisitError } from "../lib/nextVisit.js";

const NOW = moment("2027-01-13T10:00:00").toDate();
const inDays = (n) => moment(NOW).add(n, "days");

// ---- the time ----
test("a future time is read, with the 60-minute end and the old text fields", () => {
  const v = readVisitTime({ date: inDays(7).format("DD-MM-YYYY"), time: "14:30" }, NOW);
  assert.equal(moment(v.startAt).format("YYYY-MM-DD HH:mm"), inDays(7).format("YYYY-MM-DD") + " 14:30");
  assert.equal(v.endAt - v.startAt, 60 * 60 * 1000);
  assert.equal(typeof v.date, "string");
  assert.equal(typeof v.time, "string");
});

test("past, far-away and broken times are refused", () => {
  for (const body of [
    { date: inDays(-1).format("DD-MM-YYYY"), time: "10:00" },
    { date: inDays(400).format("DD-MM-YYYY"), time: "10:00" },
    { date: "31-02-2027", time: "10:00" },
    { date: inDays(3).format("DD-MM-YYYY"), time: "25:00" },
    {},
  ]) {
    assert.throws(() => readVisitTime(body, NOW), NextVisitError, JSON.stringify(body));
  }
});

// ---- fresh answers needed? ----
test("answers are needed if missing, or too old at the visit", () => {
  const startAt = inDays(20).toDate();
  assert.equal(needsQuestions({ status: "approved", startAt, assessment: null }, NOW), true);
  assert.equal(needsQuestions({ status: "approved", startAt, assessment: { validUntil: inDays(14).toDate() } }, NOW), true);
  assert.equal(needsQuestions({ status: "pending", startAt, assessment: { validUntil: inDays(21).toDate() } }, NOW), false);
  assert.equal(needsQuestions({ status: "completed", startAt, assessment: null }, NOW), false, "only upcoming visits");
  assert.equal(needsQuestions({ status: "approved", startAt: inDays(-1).toDate(), assessment: null }, NOW), false);
  assert.equal(needsQuestions({ status: "approved", startAt: null, assessment: null }, NOW), false, "old bookings without a real time");
});

// ---- a small fake database ----
const SRC = "11111111-1111-4111-8111-111111111111";
const DOC2 = "22222222-2222-4222-8222-222222222222";
const fakeDb = ({ source = {}, openNext = 0, busy = 0, assessment = null, target = {}, booking = {} } = {}) => {
  const state = { created: [], notes: [], updates: [] };
  const db = {
    booking: {
      findUnique: async ({ where }) =>
        where.id === SRC
          ? { id: SRC, userId: "pat", status: "completed", doctorId: "doc1", doctor: { userId: "u-doc1", firstName: "A", lastName: "One" }, startAt: inDays(5).toDate(), referralConfirmed: false, ...source, ...booking }
          : null,
      count: async ({ where }) => (where.OR?.[0]?.followUpOfId ? openNext : busy),
      create: async ({ data }) => { state.created.push(data); return { id: "new", ...data }; },
      updateMany: async ({ data }) => { state.updates.push(data); return { count: 1 }; },
      deleteMany: async ({ where }) => { state.deleted = (state.deleted ?? []).concat(where.id); return { count: 1 }; },
      update: async ({ data }) => { state.updates.push(data); return {}; },
    },
    assessment: { findFirst: async () => assessment },
    doctor: { findUnique: async ({ where }) => (where.id === DOC2 ? { id: DOC2, userId: "u-doc2", status: "approved", firstName: "B", lastName: "Two", specialization: "Psychiatry", ...target } : null) },
    notification: { create: async ({ data }) => state.notes.push(data) },
  };
  db.$transaction = (fn) => fn(db);
  return { state, db };
};
const slot = { date: inDays(7).format("DD-MM-YYYY"), time: "11:00" };
const clock = () => NOW;

test("a follow-up starts approved, keeps the link, and tells the patient", async () => {
  const { state, db } = fakeDb({ assessment: { id: "as-1" } });
  await bookFollowUp({ db, bookingId: SRC, doctorUserId: "u-doc1", body: slot, clock });
  const b = state.created[0];
  assert.deepEqual({ status: b.status, followUpOfId: b.followUpOfId, userId: b.userId, doctorId: b.doctorId, assessmentId: b.assessmentId }, { status: "approved", followUpOfId: SRC, userId: "pat", doctorId: "doc1", assessmentId: "as-1" });
  assert.equal(state.notes[0].userId, "pat");
  assert.equal(state.notes[0].onClickPath, "/appointments");
});

test("with answers too old at the visit, the follow-up has no assessment yet", async () => {
  const { state, db } = fakeDb({ assessment: null });
  await bookFollowUp({ db, bookingId: SRC, doctorUserId: "u-doc1", body: slot, clock });
  assert.equal(state.created[0].assessmentId, null);
});

test("follow-up refusals: not your patient, visit not over, already booked, time taken", async () => {
  const cases = [
    [{}, "u-other", 403],
    [{ source: { status: "approved" } }, "u-doc1", 409],
    [{ openNext: 1 }, "u-doc1", 409],
    [{ busy: 1 }, "u-doc1", 409],
  ];
  for (const [opts, user, status] of cases) {
    const { state, db } = fakeDb(opts);
    await assert.rejects(bookFollowUp({ db, bookingId: SRC, doctorUserId: user, body: slot, clock }), (e) => e.status === status, JSON.stringify(opts));
    assert.equal(state.created.length, 0);
  }
  await assert.rejects(bookFollowUp({ db: fakeDb().db, bookingId: "bad", doctorUserId: "u-doc1", body: slot, clock }), (e) => e.status === 404);
});

test("a referral starts pending, unconfirmed and with no time, with the new doctor (B16)", async () => {
  const { state, db } = fakeDb();
  // A time sent by an old page is ignored.
  await referPatient({ db, bookingId: SRC, doctorUserId: "u-doc1", body: { ...slot, doctorId: DOC2 }, clock });
  const b = state.created[0];
  assert.deepEqual(
    { status: b.status, referralConfirmed: b.referralConfirmed, referredFromId: b.referredFromId, doctorId: b.doctorId, startAt: b.startAt, endAt: b.endAt, date: b.date, time: b.time },
    { status: "pending", referralConfirmed: false, referredFromId: SRC, doctorId: DOC2, startAt: null, endAt: null, date: "", time: "" }
  );
  assert.match(state.notes[0].message, /referred you to Dr\. B Two \(Psychiatry\)\. Please pick a time/);
});

test("a referral needs only the doctor, not a time", async () => {
  const { state, db } = fakeDb();
  await referPatient({ db, bookingId: SRC, doctorUserId: "u-doc1", body: { doctorId: DOC2 }, clock });
  assert.equal(state.created.length, 1);
});

test("referral refusals: unapproved doctor, the same doctor, the patient themselves", async () => {
  for (const [opts, doctorId] of [[{ target: { status: "pending" } }, DOC2], [{}, "33333333-3333-4333-8333-333333333333"], [{ target: { id: "doc1" } }, DOC2], [{ target: { userId: "pat" } }, DOC2]]) {
    const { state, db } = fakeDb(opts);
    await assert.rejects(referPatient({ db, bookingId: SRC, doctorUserId: "u-doc1", body: { ...slot, doctorId }, clock }), NextVisitError);
    assert.equal(state.created.length, 0);
  }
});

// A referral waiting for the patient, with no time yet (B16).
const waiting = (more = {}) => ({ booking: { status: "pending", referralConfirmed: false, startAt: null, doctorId: DOC2, doctor: { userId: "u-doc2" } }, ...more });

test("the patient picks a free time and confirms; the time is saved and the new doctor is told", async () => {
  const { state, db } = fakeDb(waiting({ assessment: { id: "as-1" } }));
  await confirmReferral({ db, bookingId: SRC, patientId: "pat", body: slot, clock });
  const u = state.updates[0];
  assert.equal(u.referralConfirmed, true);
  assert.equal(moment(u.startAt).format("DD-MM-YYYY HH:mm"), `${slot.date} 11:00`);
  assert.equal(u.endAt - u.startAt, 60 * 60 * 1000);
  assert.equal(u.assessmentId, "as-1");
  assert.equal(typeof u.date, "string");
  assert.equal(state.notes[0].userId, "u-doc2");
});

test("confirming without a time, with a past time, or with a busy time fails", async () => {
  for (const [more, body, status] of [
    [{}, {}, 422],
    [{}, { date: inDays(-1).format("DD-MM-YYYY"), time: "10:00" }, 422],
    [{ busy: 1 }, slot, 409],
  ]) {
    const { state, db } = fakeDb(waiting(more));
    await assert.rejects(confirmReferral({ db, bookingId: SRC, patientId: "pat", body, clock }), (e) => e.status === status, JSON.stringify(body));
    assert.equal(state.updates.length, 0);
    assert.equal(state.notes.length, 0);
  }
});

test("only the patient can confirm, and only a waiting referral", async () => {
  await assert.rejects(confirmReferral({ db: fakeDb(waiting()).db, bookingId: SRC, patientId: "someone-else", body: slot, clock }), (e) => e.status === 404);
  const normal = fakeDb({ booking: { status: "pending", referralConfirmed: null, startAt: null } });
  await assert.rejects(confirmReferral({ db: normal.db, bookingId: SRC, patientId: "pat", body: slot, clock }), (e) => e.status === 409);
  const rejected = fakeDb({ booking: { status: "rejected", referralConfirmed: false, startAt: null } });
  await assert.rejects(confirmReferral({ db: rejected.db, bookingId: SRC, patientId: "pat", body: slot, clock }), (e) => e.status === 409);
});

test("a referral made before B16, with a time, still confirms without one", async () => {
  const { state, db } = fakeDb({ booking: { status: "pending", referralConfirmed: false, startAt: inDays(5).toDate(), doctor: { userId: "u-doc2" } } });
  await confirmReferral({ db, bookingId: SRC, patientId: "pat", clock });
  assert.deepEqual(state.updates[0], { referralConfirmed: true });
  assert.equal(state.notes[0].userId, "u-doc2");
  const past = fakeDb({ booking: { status: "pending", referralConfirmed: false, startAt: inDays(-1).toDate(), doctor: { userId: "u-doc2" } } });
  await assert.rejects(confirmReferral({ db: past.db, bookingId: SRC, patientId: "pat", clock }), (e) => e.status === 409);
});

test("fresh answers are attached only if still valid at the visit", async () => {
  const ok = fakeDb({ booking: { status: "approved" }, assessment: { id: "33333333-3333-4333-8333-333333333333", validUntil: inDays(14).toDate() } });
  await attachAssessment({ db: ok.db, bookingId: SRC, patientId: "pat", assessmentId: "33333333-3333-4333-8333-333333333333", clock });
  assert.deepEqual(ok.state.updates[0], { assessmentId: "33333333-3333-4333-8333-333333333333" });
  const old = fakeDb({ booking: { status: "approved", startAt: inDays(20).toDate() }, assessment: { id: "x", validUntil: inDays(14).toDate() } });
  await assert.rejects(attachAssessment({ db: old.db, bookingId: SRC, patientId: "pat", assessmentId: "33333333-3333-4333-8333-333333333333", clock }), /too old/);
});

test("an expired license blocks a follow-up and a referral (T27)", async () => {
  const expired = moment(NOW).subtract(1, "day").toDate();
  let { state, db } = fakeDb({ source: { doctor: { userId: "u-doc1", firstName: "A", lastName: "One", licenseExpiresAt: expired } } });
  await assert.rejects(bookFollowUp({ db, bookingId: SRC, doctorUserId: "u-doc1", body: slot, clock }), (e) => e.status === 409 && /license has expired/.test(e.message));
  assert.equal(state.created.length, 0);

  ({ state, db } = fakeDb({ target: { licenseExpiresAt: expired } }));
  await assert.rejects(referPatient({ db, bookingId: SRC, doctorUserId: "u-doc1", body: { ...slot, doctorId: DOC2 }, clock }), (e) => e.status === 422 && /cannot take new bookings/.test(e.message));
  assert.equal(state.created.length, 0);

  // On the last day the license still counts.
  ({ state, db } = fakeDb({ target: { licenseExpiresAt: moment(NOW).startOf("day").toDate() } }));
  await referPatient({ db, bookingId: SRC, doctorUserId: "u-doc1", body: { ...slot, doctorId: DOC2 }, clock });
  assert.equal(state.created.length, 1);
});

// ---- cancel a waiting referral (B17) ----
const fromDoc1 = { referredFrom: { doctor: { userId: "u-doc1", firstName: "A", lastName: "One" } } };

test("the referring doctor cancels a waiting referral; it is deleted and the patient told", async () => {
  const { state, db } = fakeDb({ booking: { status: "pending", referralConfirmed: false, startAt: null, ...fromDoc1 } });
  await cancelReferral({ db, bookingId: SRC, doctorUserId: "u-doc1" });
  assert.deepEqual(state.deleted, [SRC]);
  assert.equal(state.notes[0].userId, "pat");
  assert.equal(state.notes[0].type, "referral-cancelled");
});

test("cancel: only the referring doctor, and only while it waits", async () => {
  const waiting = { status: "pending", referralConfirmed: false, startAt: null, ...fromDoc1 };
  for (const [booking, user, status] of [
    [waiting, "u-doc2", 404],
    [{ ...waiting, referredFrom: null }, "u-doc1", 404],
    [{ ...waiting, startAt: inDays(3).toDate(), referralConfirmed: true }, "u-doc1", 409],
    [{ ...waiting, referralConfirmed: true }, "u-doc1", 409],
    [{ ...waiting, status: "rejected" }, "u-doc1", 409],
  ]) {
    const { state, db } = fakeDb({ booking });
    await assert.rejects(cancelReferral({ db, bookingId: SRC, doctorUserId: user }), (e) => e.status === status, JSON.stringify(booking));
    assert.equal(state.deleted, undefined);
    assert.equal(state.notes.length, 0);
  }
  await assert.rejects(cancelReferral({ db: fakeDb().db, bookingId: "bad", doctorUserId: "u-doc1" }), (e) => e.status === 404);
});
