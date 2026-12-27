// Settings for the database connection pool (task T07a).
// Pure: reads only the env it is given, so it is easy to test.
//
// Why these values:
//   The first connection to Supabase takes about 3 seconds (it sets up the
//   encrypted link). The pg default closes idle connections after
//   10 seconds, so requests kept paying that cost again.

import fs from "fs";

// Reads a whole number from env, or uses the default.
const whole = (env, name, fallback, min, max) => {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  }
  return value;
};

// Options for the pg connection pool.
export const poolConfig = (env = process.env, readFile = fs.readFileSync) => {
  // Health data must travel encrypted (spec rule A3).
  // With DATABASE_CA_CERT we also check we talk to the real database.
  // Without it, the link is still encrypted, but the identity is not checked.
  const ssl = env.DATABASE_CA_CERT
    ? { ca: readFile(env.DATABASE_CA_CERT, "utf8") }
    : { rejectUnauthorized: false };

  const max = whole(env, "DATABASE_POOL_MAX", 5, 1, 50);
  return {
    connectionString: env.DATABASE_URL,
    ssl,
    // At most this many connections per process. Supabase limits the total,
    // and later steps run several processes.
    max,
    // Keep at least one connection open, so there is always a warm one.
    min: Math.min(1, max),
    // Close a spare idle connection only after 5 minutes (pg default: 10 s).
    idleTimeoutMillis: whole(env, "DATABASE_IDLE_TIMEOUT_MS", 5 * 60 * 1000, 1000, 60 * 60 * 1000),
    // Give up connecting after 10 s (pg default: wait forever).
    connectionTimeoutMillis: whole(env, "DATABASE_CONNECT_TIMEOUT_MS", 10 * 1000, 1000, 60 * 1000),
    // Send small "still here" packets, so routers do not drop quiet links.
    keepAlive: true,
    // Names our connections in the database's own views. Supabase shows it
    // as "Supavisor - sunshine-health".
    application_name: env.DATABASE_APP_NAME || "sunshine-health",
  };
};

// The address "prisma migrate" uses.
// The app uses Supabase's transaction pooler (port 6543): it allows many
// connections at once. But migrations need one steady connection for the
// whole run, so they use the session pooler (port 5432, same host).
//   - DIRECT_URL set          -> use it
//   - DATABASE_URL on 6543    -> the same address on port 5432
//   - anything else           -> DATABASE_URL as it is
export const migrationUrl = (env = process.env) => {
  if (env.DIRECT_URL) return env.DIRECT_URL;
  const url = env.DATABASE_URL;
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (parsed.port === "6543" && parsed.hostname.includes("pooler.supabase.com")) {
      parsed.port = "5432";
      return parsed.toString();
    }
  } catch {
    // Not a URL we can read: let Prisma report it.
  }
  return url;
};

// Default limits for Prisma transactions (Prisma's own default wait is 2 s,
// shorter than one new Supabase connection).
export const transactionOptions = (env = process.env) => ({
  maxWait: whole(env, "DATABASE_TX_MAX_WAIT_MS", 10 * 1000, 1000, 60 * 1000),
  timeout: whole(env, "DATABASE_TX_TIMEOUT_MS", 20 * 1000, 1000, 120 * 1000),
});
