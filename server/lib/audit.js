// Writes one entry to the audit log (spec rule A3, design 7.6).
//
// Used for: every LLM call, every alert acknowledgement,
// every threshold change, every plan approval.
//
// Only the fields listed below are saved. Anything else is dropped,
// so PHI cannot slip into the log through an extra field.

import prisma from "./db.js";

export const ACTOR_ROLES = ["patient", "doctor", "admin", "system"];
export const OUTCOMES = ["ok", "error"];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Checks an entry and returns only the allowed fields.
// Throws on a bad entry: a broken audit write must be loud, not silent.
export const buildEntry = (entry) => {
  const {
    actorId = null,
    actorRole,
    action,
    targetType = null,
    targetId = null,
    provider = null,
    model = null,
    redactions = null,
    outcome = "ok",
    durationMs = null,
  } = entry ?? {};

  if (!ACTOR_ROLES.includes(actorRole)) {
    throw new Error(`Audit: actorRole must be one of ${ACTOR_ROLES.join(", ")}.`);
  }
  if (typeof action !== "string" || !/^[a-z_]+(\.[a-z_]+)+$/.test(action)) {
    throw new Error('Audit: action must look like "area.verb", e.g. "plan.approve".');
  }
  if (actorRole !== "system" && !UUID_PATTERN.test(String(actorId))) {
    throw new Error("Audit: actorId must be a user id, unless actorRole is system.");
  }
  if (targetId !== null && !UUID_PATTERN.test(String(targetId))) {
    throw new Error("Audit: targetId must be an id.");
  }
  if (!OUTCOMES.includes(outcome)) {
    throw new Error(`Audit: outcome must be one of ${OUTCOMES.join(", ")}.`);
  }
  for (const [name, value] of [["redactions", redactions], ["durationMs", durationMs]]) {
    if (value !== null && !(Number.isInteger(value) && value >= 0)) {
      throw new Error(`Audit: ${name} must be a whole number, 0 or more.`);
    }
  }

  return {
    actorId: actorRole === "system" ? null : actorId,
    actorRole,
    action,
    targetType,
    targetId,
    provider,
    model,
    redactions,
    outcome,
    durationMs,
  };
};

// Builds the writer. "createFn" can be swapped for a fake in tests.
export const makeWriteAudit = (createFn) => async (entry) =>
  createFn(buildEntry(entry));

// The real writer.
export const writeAudit = makeWriteAudit((data) =>
  prisma.auditLog.create({ data })
);
