// Calls the AI through OpenRouter (an OpenAI-style chat API).
// Asks for our exact JSON shape, and only for providers that keep no data.

import { analysisJsonSchema } from "./schema.js";

// fetchFn can be swapped for a fake in tests.
export const makeLlmClient = (config, fetchFn = fetch) => async (messages) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetchFn(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "X-OpenRouter-Title": "Sunshine Health",
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.2,
        max_tokens: 2000,
        response_format: {
          type: "json_schema",
          json_schema: { name: "session_analysis", strict: true, schema: analysisJsonSchema },
        },
        provider: {
          // Only providers that do not keep or train on our data.
          // This rule is strict: privacy matters more than anything else here.
          data_collection: "deny",
          ...(config.zdr ? { zdr: true } : {}),
          // We do NOT add "require_parameters": the private providers may not
          // support response_format. Then the AI still gets the shape in its
          // instructions, and llm/schema.js refuses any answer with the wrong
          // shape (it counts as a failed try). Found in the T13 test.
        },
      }),
    });

    if (!res.ok) {
      // Keep only a short error text. Never log the prompt.
      const body = (await res.text()).slice(0, 300);
      throw new Error(`AI provider answered ${res.status}: ${body}`);
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    return { content, usage: data?.usage ?? null, model: data?.model ?? config.model };
  } catch (err) {
    if (err.name === "AbortError") throw new Error(`The AI did not answer within ${config.timeoutMs / 1000} seconds.`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
};
