// Login sessions (spec B13, item 2, task T30). HIPAA asks for automatic
// log-off.
//
// - A login token works for SESSION_TOKEN_MINUTES (default 30).
//   While the user is active, the website asks for a new one
//   (POST /auth/refresh-token), so active users stay logged in.
//   A stolen token stops working within that time.
// - The website logs out after SESSION_IDLE_MINUTES (default 15) with no
//   mouse or keyboard use. The server sends this number at login.

import jwt from "jsonwebtoken";

const readMinutes = (value, fallback, min, max) => {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

export const readSessionSettings = (env = process.env) => {
  const tokenMinutes = readMinutes(env.SESSION_TOKEN_MINUTES, 30, 5, 240);
  // Idle time can never be longer than a token lasts.
  const idleMinutes = Math.min(readMinutes(env.SESSION_IDLE_MINUTES, 15, 1, 120), tokenMinutes);
  return { tokenMinutes, idleMinutes };
};

// A new login token for this user.
export const signSessionToken = (userId, { tokenMinutes } = readSessionSettings(), secret = process.env.JWT_SECRET) =>
  jwt.sign({ id: userId }, secret, { expiresIn: `${tokenMinutes}m` });

// What the website needs to know about the session, sent with every token.
export const sessionInfo = (settings = readSessionSettings()) => ({
  idleMinutes: settings.idleMinutes,
  tokenMinutes: settings.tokenMinutes,
});
