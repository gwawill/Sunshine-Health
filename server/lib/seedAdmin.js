// Makes sure the first admin exists (task T08a).
//
// The admin's details come from server/.env, never from git:
//   ADMIN_EMAIL     required to seed. If empty, the seed does nothing.
//   ADMIN_NAME      optional, default "Admin".
//   ADMIN_PASSWORD  only needed the first time, to create the account.
//                   Same rule as register. Can be removed from .env after.
//
// What it does:
//   - no ADMIN_EMAIL           -> skip
//   - no account yet           -> create it as admin
//   - account exists, not admin -> make it admin (password not touched)
//   - account exists with no password (made with Google or Microsoft)
//                               -> make it admin and set ADMIN_PASSWORD,
//                                  because the admin can only log in with
//                                  a password (spec B18)
//   - account is already admin -> nothing
// Safe to run again and again.

import validator from "validator";
import { passwordProblem } from "./password.js";

// Pure: decides what to do. No database, so it is easy to test.
// existingUser is { isAdmin, hasPassword } or null.
export const planAdminSeed = (env, existingUser) => {
  const email = (env.ADMIN_EMAIL ?? "").trim();
  if (!email) {
    return { action: "skip", message: "ADMIN_EMAIL is empty, so no admin was seeded." };
  }
  if (!validator.isEmail(email)) {
    return { action: "error", message: "ADMIN_EMAIL is not a valid email." };
  }
  if (existingUser?.isAdmin) {
    return { action: "none", email, message: `${email} is already an admin. Nothing changed.` };
  }
  const password = env.ADMIN_PASSWORD;
  if (existingUser && existingUser.hasPassword !== false) {
    return { action: "promote", email, message: `${email} existed and is now an admin. Password not changed.` };
  }
  if (existingUser) {
    if (!password) {
      return {
        action: "error",
        message: `${email} has no password (made with Google or Microsoft). Set ADMIN_PASSWORD in .env: the admin logs in with a password only.`,
      };
    }
    const problem = passwordProblem(password);
    if (problem) {
      return { action: "error", message: `ADMIN_PASSWORD: ${problem}` };
    }
    return {
      action: "promote",
      setPassword: true,
      email,
      message: `${email} existed and is now an admin, with ADMIN_PASSWORD as its password.`,
    };
  }

  if (!password) {
    return {
      action: "error",
      message: `No account for ${email} yet. Set ADMIN_PASSWORD in .env to create it.`,
    };
  }
  const problem = passwordProblem(password);
  if (problem) {
    return { action: "error", message: `ADMIN_PASSWORD: ${problem}` };
  }
  const name = (env.ADMIN_NAME ?? "").trim() || "Admin";
  return { action: "create", email, name, message: `Admin account ${email} created.` };
};
