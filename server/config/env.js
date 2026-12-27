// Checks that the .env keys a process needs are set.
// We check at start-up, so a missing key stops the process
// with a clear message instead of failing later.

// Keys the api server cannot run without.
export const SERVER_KEYS = [
  "DATABASE_URL",
  "JWT_SECRET",
  "DATA_ENCRYPTION_KEY",
  "RABBITMQ_URL",
];

// Returns the keys that are missing or empty.
export const findMissingEnv = (keys, env = process.env) =>
  keys.filter((key) => !env[key] || String(env[key]).trim() === "");

// Throws one error that lists every missing key.
export const checkEnv = (keys, env = process.env) => {
  const missing = findMissingEnv(keys, env);
  if (missing.length > 0) {
    throw new Error(
      `Missing .env keys: ${missing.join(", ")}. See server/.env.example.`
    );
  }
};
