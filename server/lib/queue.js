// RabbitMQ: send and receive background jobs (design 8.9).
// The RabbitMQ server is a cloud service (CloudAMQP), address in RABBITMQ_URL.
//
//   publish("system.ping", { id: "..." })      from the server or a script
//   consume("system.ping", async (payload) => { ... })   in the worker
//
// Each job type has three durable queues (see lib/jobRules.js):
//   <name>          jobs to do
//   <name>.wait     a failed job waits here, then goes back to <name>
//   <name>.failed   jobs that failed every try (kept, never lost)
// Messages are saved to disk by RabbitMQ, so jobs survive a restart.

import amqp from "amqplib";
import { jobSettings, queueNames, afterFailure, checkPayload } from "./jobRules.js";

let connection = null;
let channel = null;
let connecting = null;
let closedOnPurpose = false;
const prepared = new Set();
// Consumers to start again after a reconnect.
const consumers = new Map();

const log = (msg) => console.log(`[queue] ${msg}`);

// Never print the address: it holds the password.
const connectOnce = async () => {
  const url = process.env.RABBITMQ_URL;
  if (!url) throw new Error("RABBITMQ_URL is missing. See server/.env.example.");

  // heartbeat 10 s: if a worker dies without saying goodbye, RabbitMQ
  // notices within about 30 s and gives its unfinished job to another worker.
  const conn = await amqp.connect(url, { heartbeat: 10 });
  const ch = await conn.createConfirmChannel();
  await ch.prefetch(Number(process.env.WORKER_PREFETCH ?? 1));

  conn.on("error", (err) => log(`connection error: ${err.message}`));
  // If RabbitMQ closes the channel (for example after a bad request),
  // close the whole connection. The "close" handler below then reconnects
  // cleanly and starts the job handlers again.
  ch.on("error", (err) => log(`channel error: ${err.message}`));
  ch.on("close", () => {
    if (connection === conn && !closedOnPurpose) {
      conn.close().catch(() => {});
    }
  });
  conn.on("close", () => {
    connection = null;
    channel = null;
    prepared.clear();
    if (!closedOnPurpose) {
      log("connection lost, reconnecting...");
      reconnectSoon();
    }
  });

  connection = conn;
  channel = ch;
  return ch;
};

// Try again with a growing pause (1 s, 2 s, 4 s ... up to 30 s).
const reconnectSoon = (delay = 1000) => {
  setTimeout(async () => {
    try {
      await getChannel();
      // Start the job handlers again on the new connection.
      for (const [name, handler] of consumers) await startConsumer(name, handler);
      log("reconnected");
    } catch (err) {
      log(`reconnect failed: ${err.message}`);
      reconnectSoon(Math.min(delay * 2, 30000));
    }
  }, delay).unref?.();
};

export const getChannel = async () => {
  if (channel) return channel;
  if (!connecting) {
    closedOnPurpose = false;
    connecting = connectOnce().finally(() => {
      connecting = null;
    });
  }
  return connecting;
};

// Creates the three queues of a job type (safe to repeat).
const prepare = async (ch, name) => {
  if (prepared.has(name)) return;
  const q = queueNames(name);
  await ch.assertQueue(q.main, { durable: true });
  await ch.assertQueue(q.failed, { durable: true });
  // A message in the wait queue goes back to the main queue when its
  // "expiration" is over (a RabbitMQ dead-letter rule).
  await ch.assertQueue(q.wait, {
    durable: true,
    deadLetterExchange: "",
    deadLetterRoutingKey: q.main,
  });
  prepared.add(name);
};

const send = (ch, queue, body, options) =>
  new Promise((resolve, reject) => {
    ch.sendToQueue(queue, Buffer.from(JSON.stringify(body)), { persistent: true, contentType: "application/json", ...options }, (err) =>
      err ? reject(err) : resolve()
    );
  });

// Puts a job on its queue. Resolves when RabbitMQ has safely stored it.
export const publish = async (name, payload) => {
  jobSettings(name);
  checkPayload(payload);
  const ch = await getChannel();
  await prepare(ch, name);
  await send(ch, queueNames(name).main, payload, { headers: { "x-attempt": 1 } });
};

const startConsumer = async (name, handler) => {
  const ch = channel;
  await prepare(ch, name);
  const settings = jobSettings(name);
  const q = queueNames(name);

  await ch.consume(q.main, async (msg) => {
    if (!msg) return;
    const attempt = Number(msg.properties.headers?.["x-attempt"] ?? 1);
    let payload;
    try {
      payload = JSON.parse(msg.content.toString());
      await handler(payload, { attempt });
      ch.ack(msg);
    } catch (err) {
      const next = afterFailure(attempt, settings);
      try {
        if (next.action === "retry" && payload) {
          await send(ch, q.wait, payload, {
            headers: { "x-attempt": next.nextAttempt },
            expiration: String(next.delayMs),
          });
          log(`${name}: try ${attempt} failed, will try again (${err.message})`);
        } else {
          // Only the error message is kept with the job: never patient data.
          await send(ch, q.failed, { payload: payload ?? null, error: String(err.message).slice(0, 300), attempts: attempt, failedAt: new Date().toISOString() });
          log(`${name}: failed after ${attempt} tries (${err.message})`);
        }
        ch.ack(msg);
      } catch (moveErr) {
        // Could not move it: give it back to RabbitMQ to try later.
        log(`${name}: could not move a failed job (${moveErr.message})`);
        ch.nack(msg, false, true);
      }
    }
  });
};

// Starts handling one job type. Stays active across reconnects.
export const consume = async (name, handler) => {
  jobSettings(name);
  consumers.set(name, handler);
  await getChannel();
  await startConsumer(name, handler);
};

// For /health: can we reach RabbitMQ? "up" or "down".
export const queueStatus = async (timeoutMs = 5000) => {
  let timer;
  try {
    await Promise.race([
      getChannel(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
    return "up";
  } catch {
    return "down";
  } finally {
    clearTimeout(timer);
  }
};

// Closes the connection, for example when a script or the worker stops.
export const closeQueue = async () => {
  closedOnPurpose = true;
  consumers.clear();
  try {
    await connection?.close();
  } catch {
    // Already closed.
  }
  connection = null;
  channel = null;
  prepared.clear();
};
