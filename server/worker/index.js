// The worker: a separate program that does slow background jobs (design 2).
// Start it with:  npm run worker
//
// Today it only knows test jobs (T11). The AI summary job comes in T13.

import "dotenv/config";
import "colors";
import prisma from "../lib/db.js";
import { checkEnv } from "../config/env.js";
import { loadKey } from "../lib/crypto.js";
import { consume, closeQueue } from "../lib/queue.js";

// Jobs this worker handles. Each gets only ids (lib/jobRules.js).
const HANDLERS = {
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
