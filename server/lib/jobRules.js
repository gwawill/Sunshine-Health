// Rules for background jobs (design 8.9). Pure: no RabbitMQ, easy to test.
//
// Privacy rule: a job carries only ids, never health details.
// The worker loads what it needs from the database itself.

// Every job type the app knows, with its retry settings.
// "attempts" counts the first try. After the last one, the job is moved
// to "<queue>.failed", so it is never silently lost.
export const JOBS = Object.freeze({
  // A test job for T11: proves the server -> RabbitMQ -> worker path.
  "system.ping": { attempts: 3, retryDelayMs: 2000 },
  // A test job that always fails: proves retry and the failed list.
  "system.fail": { attempts: 3, retryDelayMs: 1000 },
  // The AI summary after a chat (T13). Payload: { analysisId }.
  // 3 tries, 30 seconds apart (design 8.4).
  "analysis.session": { attempts: 3, retryDelayMs: 30000 },
  // One email (T15). Payload: { userId, template }. 5 tries, a minute apart.
  "email.send": { attempts: 5, retryDelayMs: 60000 },
});

export const jobSettings = (name) => {
  const settings = JOBS[name];
  if (!settings) throw new Error(`Unknown job "${name}".`);
  return settings;
};

// The three queues behind one job type.
// QUEUE_PREFIX (optional) keeps separate runs apart on one RabbitMQ server.
// For example tests use "test." so their jobs never reach a normal worker.
export const queuePrefix = (env = process.env) => {
  const prefix = env.QUEUE_PREFIX ?? "";
  if (!/^[a-z0-9.-]*$/.test(prefix)) {
    throw new Error("QUEUE_PREFIX may only hold small letters, numbers, dots and dashes.");
  }
  return prefix;
};

export const queueNames = (name, prefix = queuePrefix()) => ({
  main: `${prefix}${name}`,
  // A job waits here before its next try. When its time is up,
  // RabbitMQ sends it back to the main queue by itself.
  wait: `${prefix}${name}.wait`,
  failed: `${prefix}${name}.failed`,
});

// What to do after a failed try. attempt counts from 1.
export const afterFailure = (attempt, settings) =>
  attempt < settings.attempts
    ? { action: "retry", nextAttempt: attempt + 1, delayMs: settings.retryDelayMs }
    : { action: "fail" };

// A payload may hold only simple values: ids, numbers, true/false.
// No long text, so no chat text or answers can slip into a job by mistake.
export const checkPayload = (payload) => {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("A job payload must be an object.");
  }
  for (const [key, value] of Object.entries(payload)) {
    const ok =
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null ||
      (typeof value === "string" && value.length <= 100);
    if (!ok) {
      throw new Error(`Job payload field "${key}" must be a short id or a number.`);
    }
  }
  return payload;
};
