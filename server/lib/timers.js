// Small timers that run inside the server (design 8.7).
// Today: end chats whose time is over (T10), and send AI summary jobs
// again if they got stuck (T13), move open alerts on and tell the admin
// about late reviews (T16).
// T18 adds task reminders, check-in prompts and the "stopped engaging" check.
// They stay inside the server (deployment is out of scope, 2026-12-28),
// so run only one server at a time.
//
// Every job is safe to run twice at the same time: each change only
// matches rows that still need it (see lib/chatEnd.js).

import prisma from "./db.js";
import { endChat } from "./chatEnd.js";
import { requeueStuckAnalyses } from "./analysisStart.js";
import { runAlertTimers, runReviewDeadlines } from "./alertTimers.js";
import { runEngagement } from "./engagement.js";
import { runLicenseWarnings } from "./licenseTimers.js";
import { runReferralTimers } from "./referralTimers.js";

// How often the timers run. Default: every minute.
export const timerIntervalMs = (env = process.env) => {
  const value = Number(env.TIMER_INTERVAL_MS ?? 60000);
  if (!Number.isInteger(value) || value < 1000 || value > 3600000) {
    throw new Error("TIMER_INTERVAL_MS must be a whole number from 1000 to 3600000.");
  }
  return value;
};

// Ends every approved chat whose time is over.
// Builds the job; "db" and "end" can be swapped in tests.
export const makeChatTimeouts = ({ db, end }) => async (now = new Date()) => {
  const due = await db.booking.findMany({
    where: { status: "approved", endAt: { lte: now } },
    select: { id: true },
    take: 100,
  });
  let ended = 0;
  for (const { id } of due) {
    const result = await end(id, "timeout");
    if (result.ended) ended++;
  }
  return { checked: due.length, ended };
};

export const runChatTimeouts = makeChatTimeouts({ db: prisma, end: endChat });

// Runs a job, but never two copies of the same job at once in this process.
export const makeGuardedJob = (name, job, log = console) => {
  let running = false;
  return async () => {
    if (running) return { skipped: true };
    running = true;
    try {
      return await job();
    } catch (err) {
      // A failed run is logged; the next run tries again.
      log.error(`Timer "${name}" failed: ${err.message}`);
      return { failed: true };
    } finally {
      running = false;
    }
  };
};

// Starts all timers. Returns a function that stops them.
export const startTimers = (intervalMs = timerIntervalMs()) => {
  const jobs = [
    makeGuardedJob("chat timeouts", () => runChatTimeouts()),
    makeGuardedJob("stuck AI summaries", () => requeueStuckAnalyses()),
    makeGuardedJob("alert timers", () => runAlertTimers()),
    makeGuardedJob("review deadlines", () => runReviewDeadlines()),
    makeGuardedJob("reminders and check-ins", () => runEngagement()),
    makeGuardedJob("license expiry warnings", () => runLicenseWarnings()),
    makeGuardedJob("waiting referrals", () => runReferralTimers()),
  ];
  const runAll = () => jobs.forEach((job) => job());
  const handle = setInterval(runAll, intervalMs);
  // Also run once soon after start-up, so nothing waits a whole minute.
  const first = setTimeout(runAll, 5000);
  return () => {
    clearInterval(handle);
    clearTimeout(first);
  };
};
