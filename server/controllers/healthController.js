import mongoose from "mongoose";
import connectDB from "../database/db.js";

// How long we wait for MongoDB before we call it "down".
const DB_CHECK_TIMEOUT_MS = 3000;

// Tries to reach MongoDB. Returns "up" or "down".
const checkMongo = async () => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("MongoDB check timed out")),
      DB_CHECK_TIMEOUT_MS
    );
  });

  try {
    await Promise.race([connectDB(), timeout]);
    // readyState 1 means "connected".
    return mongoose.connection.readyState === 1 ? "up" : "down";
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
  const mongo = await checkMongo();
  const ok = mongo === "up";

  return res.status(ok ? 200 : 503).json({
    success: ok,
    status: ok ? "ok" : "degraded",
    mongo,
    uptimeSeconds: Math.round(process.uptime()),
  });
};
