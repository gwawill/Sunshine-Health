// The one password rule (task T08a). The server is the judge.
// The register page repeats the same rule (client/src/utils/passwordRule.js),
// only to give a quick message. Keep the two in step.
//
// Rule:
//   - at least 8 characters
//   - at least one letter and one number
//   - any symbols are allowed
//   - at most 72 bytes: bcrypt (our hashing library) ignores anything longer,
//     so a longer password would only look stronger than it is

import bcrypt from "bcrypt";

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72;

export const PASSWORD_RULE_MESSAGE =
  "Password must have at least 8 characters, with at least one letter and one number. Symbols are allowed.";

// Returns null if the password is fine, or a message saying what is wrong.
export const passwordProblem = (password) => {
  if (typeof password !== "string" || password.length === 0) {
    return "Please provide a password.";
  }
  if (password.length < PASSWORD_MIN) {
    return PASSWORD_RULE_MESSAGE;
  }
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    return "Password is too long (at most 72 characters).";
  }
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) {
    return PASSWORD_RULE_MESSAGE;
  }
  return null;
};

// Turns a password into a bcrypt hash. Used by register and the admin seed,
// so every stored password is made the same way.
const BCRYPT_ROUNDS = 10;
export const hashPassword = async (password) =>
  bcrypt.hash(password, await bcrypt.genSalt(BCRYPT_ROUNDS));

// Checks a password against the saved hash. An account made with Google
// or Microsoft has no hash (spec B18): it never matches, and never crashes.
export const passwordMatches = async (password, hash) =>
  typeof password === "string" && typeof hash === "string" && hash.length > 0 && bcrypt.compare(password, hash);
