// The password rule for the register page (task T08a).
// The server is the judge (server/lib/password.js). This copy only gives
// a quick message before sending. Keep the two in step.
//
// Rule: at least 8 characters, at least one letter and one number,
// any symbols allowed, at most 72 bytes (bcrypt ignores the rest).

export const PASSWORD_RULE_MESSAGE =
  "Password must have at least 8 characters, with at least one letter and one number. Symbols are allowed.";

// UTF-8 byte count. Each "%XX" from encodeURIComponent is one byte.
const byteLength = (text) =>
  encodeURIComponent(text).replace(/%[0-9A-F]{2}/gi, "x").length;

// Returns null if fine, or a message saying what is wrong.
export const passwordProblem = (password) => {
  if (!password) return "Please input your password!";
  if (password.length < 8) return PASSWORD_RULE_MESSAGE;
  if (byteLength(password) > 72) return "Password is too long (at most 72 characters).";
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) {
    return PASSWORD_RULE_MESSAGE;
  }
  return null;
};

// For an Ant Design Form.Item "validator" rule.
export const validatePassword = async (rule, value) => {
  // An empty field is reported by the "required" rule, not here.
  if (!value) return;
  const problem = passwordProblem(value);
  if (problem) throw new Error(problem);
};
