import prisma from "../lib/db.js";
import { queueStatus } from "../lib/queue.js";

// How long we wait for the database before we call it "down".
// The very first connection to Supabase can take over 3 seconds
// (it sets up the encrypted link), so we allow 5.
const DB_CHECK_TIMEOUT_MS = 5000;

// Runs a tiny query. Returns "up" or "down".
const checkDatabase = async () => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("Database check timed out")),
      DB_CHECK_TIMEOUT_MS
    );
  });

  try {
    await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
    return "up";
  } catch (err) {
    return "down";
  } finally {
    clearTimeout(timer);
  }
};

//************** HEALTH CHECK (NO LOGIN) ***********/
// Used by people and by the release script to see if the server is fine.
// It gives no private details, only "up" or "down".
export const getHealth = async (req, res) => {
  // Check both at the same time, so a slow one does not add up.
  const [database, rabbitmq] = await Promise.all([checkDatabase(), queueStatus()]);
  const ok = database === "up" && rabbitmq === "up";

  return res.status(ok ? 200 : 503).json({
    success: ok,
    status: ok ? "ok" : "degraded",
    database,
    rabbitmq,
    uptimeSeconds: Math.round(process.uptime()),
  });
};
