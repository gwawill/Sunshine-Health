// Which AI provider we use, and whether we may send it patient data
// (spec rule A3, design 7.5). Pure: reads only the env it is given.
//
// Today the provider is OpenRouter (user decision, 2026-12-27).
// OpenRouter has not signed a HIPAA agreement (BAA). So:
//   - development (NODE_ENV=development): allowed, with a warning.
//     Use fake data only.
//   - anywhere else: refused, unless LLM_BAA_SIGNED=true.
//     Set that only with a real signed agreement.

export class LlmNotAllowedError extends Error {
  constructor(message) {
    super(message);
    this.name = "LlmNotAllowedError";
  }
}

export const llmConfig = (env = process.env) => ({
  provider: "openrouter",
  baseUrl: (env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, ""),
  apiKey: env.OPENROUTER_API_KEY || "",
  model: env.OPENROUTER_MODEL || "",
  baaSigned: env.LLM_BAA_SIGNED === "true",
  development: env.NODE_ENV === "development",
  // Only providers with zero data retention (OpenRouter "zdr").
  // Set LLM_ZDR=false only if no such provider exists for the model.
  zdr: env.LLM_ZDR !== "false",
  timeoutMs: Number(env.LLM_TIMEOUT_MS ?? 60000),
});

// Throws if we may not send data to this provider now.
// Returns a warning text if it is allowed only because of development.
export const checkLlmAllowed = (config) => {
  if (!config.apiKey) throw new LlmNotAllowedError("OPENROUTER_API_KEY is missing.");
  if (!config.model) throw new LlmNotAllowedError("OPENROUTER_MODEL is missing.");
  if (config.baaSigned) return null;
  if (config.development) {
    return `${config.provider} has no signed HIPAA agreement (BAA). Allowed only because NODE_ENV=development. Use fake data only.`;
  }
  throw new LlmNotAllowedError(
    `${config.provider} has no signed HIPAA agreement (BAA). Patient data may not be sent outside development. Set LLM_BAA_SIGNED=true only with a real signed agreement.`
  );
};
