import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEndChat } from "../lib/chatEnd.js";
import { makeChatTimeouts, makeGuardedJob, timerIntervalMs } from "../lib/timers.js";

// A tiny fake database: bookings and a message count per booking.
const fakeDb = (bookings, messageCounts = {}) => ({
  chatMessage: {
    count: async ({ where }) => messageCounts[where.bookingId] ?? 0,
  },
  booking: {
    updateMany: async ({ where, data }) => {
      const b = bookings[where.id];
      if (!b || b.status !== where.status) return { count: 0 };
      Object.assign(b, data);
      return { count: 1 };
    },
    findMany: async ({ where }) =>
      Object.entries(bookings)
        .filter(([, b]) => b.status === where.status && b.endAt <= where.endAt.lte)
        .map(([id]) => ({ id })),
  },
});

const NOW = new Date("2027-01-15T11:00:00Z");

test("with messages, the chat becomes completed", async () => {
  const bookings = { b1: { status: "approved" } };
  const ended = [];
  const end = makeEndChat({ db: fakeDb(bookings, { b1: 3 }), onEnded: (r) => ended.push(r), clock: () => NOW });
  const result = await end("b1", "doctor");
  assert.deepEqual(result, { ended: true, bookingId: "b1", status: "completed", endedBy: "doctor" });
  assert.equal(bookings.b1.status, "completed");
  assert.equal(bookings.b1.chatEndedBy, "doctor");
  assert.equal(bookings.b1.chatEndedAt, NOW);
  assert.equal(ended.length, 1, "the people in the chat are told once");
});

test("with no messages, the chat becomes missed", async () => {
  const bookings = { b1: { status: "approved" } };
  const end = makeEndChat({ db: fakeDb(bookings, {}) });
  assert.equal((await end("b1", "timeout")).status, "missed");
  assert.equal(bookings.b1.status, "missed");
});

test("a chat ends only once, even if Finish and the timer come together", async () => {
  const bookings = { b1: { status: "approved" } };
  const told = [];
  const end = makeEndChat({ db: fakeDb(bookings, { b1: 1 }), onEnded: (r) => told.push(r) });
  const results = await Promise.all([end("b1", "doctor"), end("b1", "timeout")]);
  assert.equal(results.filter((r) => r.ended).length, 1);
  assert.equal(told.length, 1);
});

test("a booking that is not approved is not touched", async () => {
  const bookings = { b1: { status: "pending" } };
  const end = makeEndChat({ db: fakeDb(bookings) });
  assert.deepEqual(await end("b1", "doctor"), { ended: false });
  assert.equal(bookings.b1.status, "pending");
});

test("only 'doctor' or 'timeout' can end a chat", async () => {
  const end = makeEndChat({ db: fakeDb({}) });
  await assert.rejects(() => end("b1", "patient"), /doctor" or "timeout/);
});

test("the timer ends only approved chats whose time is over", async () => {
  const bookings = {
    over: { status: "approved", endAt: new Date("2027-01-15T10:59:00Z") },
    running: { status: "approved", endAt: new Date("2027-01-15T11:30:00Z") },
    pending: { status: "pending", endAt: new Date("2027-01-15T10:00:00Z") },
  };
  const db = fakeDb(bookings, { over: 2 });
  const run = makeChatTimeouts({ db, end: makeEndChat({ db }) });
  assert.deepEqual(await run(NOW), { checked: 1, ended: 1 });
  assert.equal(bookings.over.status, "completed");
  assert.equal(bookings.over.chatEndedBy, "timeout");
  assert.equal(bookings.running.status, "approved");
  assert.equal(bookings.pending.status, "pending");
});

test("a timer job never runs twice at once, and a failure is logged, not thrown", async () => {
  let release;
  const job = makeGuardedJob("slow", () => new Promise((r) => (release = r)));
  const first = job();
  assert.deepEqual(await job(), { skipped: true });
  release("done");
  assert.equal(await first, "done");

  const errors = [];
  const broken = makeGuardedJob("broken", async () => { throw new Error("db down"); }, { error: (m) => errors.push(m) });
  assert.deepEqual(await broken(), { failed: true });
  assert.match(errors[0], /broken.*db down/);
});

test("the timer interval is checked", () => {
  assert.equal(timerIntervalMs({}), 60000);
  assert.equal(timerIntervalMs({ TIMER_INTERVAL_MS: "2000" }), 2000);
  assert.throws(() => timerIntervalMs({ TIMER_INTERVAL_MS: "10" }), /TIMER_INTERVAL_MS/);
});
