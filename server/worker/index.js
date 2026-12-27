// The worker: a separate program that does slow background jobs (design 2).
// Start it with:  npm run worker
//
// Jobs:
//   analysis.session  the AI summary after a finished chat (T13)
//   email.send        one email, e.g. an alert (T15)
//   system.ping       test job: proves the server -> worker path (T11)
//   system.fail       test job: always fails, proves retries (T11)

import "dotenv/config";
import "colors";
import prisma from "../lib/db.js";
import { checkEnv } from "../config/env.js";
import { loadKey } from "../lib/crypto.js";
import { consume, closeQueue } from "../lib/queue.js";
import { writeAudit } from "../lib/audit.js";
import { llmConfig, checkLlmAllowed } from "../llm/config.js";
import { makeLlmClient } from "../llm/client.js";
import { makeSessionAnalysisJob } from "./jobs/sessionAnalysis.js";
import { makeSendEmailJob } from "./jobs/sendEmail.js";
import { sendAlert } from "../lib/alerts.js";
import { mailConfig, mailReady, makeMailer } from "../lib/mailer.js";

const config = llmConfig();
const mail = mailConfig();

// Jobs this worker handles. Each gets only ids (lib/jobRules.js).
const HANDLERS = {
  "analysis.session": makeSessionAnalysisJob({
    db: prisma,
    llm: makeLlmClient(config),
    config,
    writeAudit,
    sendAlert,
  }),
  "email.send": makeSendEmailJob({ db: prisma, mailer: makeMailer(mail) }),
  // Test job: proves a job can travel from the server to the worker.
  "system.ping": async (payload) => {
    console.log(`[worker] system.ping done: ${payload.id}`);
  },
  // Test job: always fails, to prove retries and the failed list.
  "system.fail": async (payload, { attempt }) => {
    throw new Error(`test failure on try ${attempt} (${payload.id})`);
  },
};

const start = async () => {
  checkEnv(["DATABASE_URL", "DATA_ENCRYPTION_KEY", "RABBITMQ_URL"]);
  loadKey();
  // Say clearly at start-up whether the AI may be used here.
  try {
    const warning = checkLlmAllowed(config);
    if (warning) console.warn(`[worker] WARNING: ${warning}`.bgYellow.black);
  } catch (err) {
    console.warn(`[worker] AI summaries will fail: ${err.message}`.bgRed.white);
  }
  if (!mailReady(mail)) {
    console.warn("[worker] Email is not set up (SMTP_HOST is missing): alert emails will fail and be kept in the failed list.".bgYellow.black);
  }
  for (const [name, handler] of Object.entries(HANDLERS)) {
    await consume(name, handler);
  }
  console.log(`[worker] ready. Jobs: ${Object.keys(HANDLERS).join(", ")}`.bgBrightGreen.black);
};

// Stop cleanly, so RabbitMQ and the database see the connections close.
const stop = async (signal) => {
  console.log(`[worker] ${signal}: stopping...`);
  await closeQueue();
  await prisma.$disconnect();
  process.exit(0);
};
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

start().catch((err) => {
  console.error(`[worker] could not start: ${err.message}`.bgRed.white);
  process.exit(1);
});
