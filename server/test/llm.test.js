import { test } from "node:test";
import assert from "node:assert/strict";
import { llmConfig, checkLlmAllowed, LlmNotAllowedError } from "../llm/config.js";
import { parseAnalysis } from "../llm/schema.js";
import { buildPrompt, MAX_CHAT_CHARS } from "../llm/prompt.js";
import { makeLlmClient } from "../llm/client.js";
import { planMentionsMedication } from "../lib/medication.js";

export const GOOD = {
  summary: "The patient sleeps badly and feels low most days.",
  riskScore: 35,
  riskReasons: ["Low mood most days"],
  plan: {
    goals: ["Sleep 7 hours a night"],
    patientTasks: ["Go to bed at the same time each night"],
    careSteps: ["Check sleep at the next visit"],
    nextAppointmentInDays: 14,
    warningSigns: ["Thoughts of self-harm"],
  },
};

// ---- config and the BAA rule ----
const KEYS = { OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "anthropic/claude-haiku-5.5" };

test("config reads the OpenRouter settings, ZDR on by default", () => {
  const c = llmConfig({ ...KEYS, OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1/" });
  assert.equal(c.baseUrl, "https://openrouter.ai/api/v1");
  assert.equal(c.model, "anthropic/claude-haiku-5.5");
  assert.equal(c.zdr, true);
  assert.equal(c.baaSigned, false);
});

test("without a BAA: allowed in development with a warning, refused elsewhere", () => {
  assert.match(checkLlmAllowed(llmConfig({ ...KEYS, NODE_ENV: "development" })), /development/);
  assert.throws(() => checkLlmAllowed(llmConfig({ ...KEYS, NODE_ENV: "production" })), LlmNotAllowedError);
  assert.throws(() => checkLlmAllowed(llmConfig({ ...KEYS })), LlmNotAllowedError);
});

test("with LLM_BAA_SIGNED=true: allowed everywhere, no warning", () => {
  assert.equal(checkLlmAllowed(llmConfig({ ...KEYS, NODE_ENV: "production", LLM_BAA_SIGNED: "true" })), null);
});

test("missing key or model is refused", () => {
  assert.throws(() => checkLlmAllowed(llmConfig({ OPENROUTER_MODEL: "m", NODE_ENV: "development" })), /API_KEY/);
  assert.throws(() => checkLlmAllowed(llmConfig({ OPENROUTER_API_KEY: "k", NODE_ENV: "development" })), /MODEL/);
});

// ---- the answer shape ----
test("a good answer is accepted, also inside ```json fences", () => {
  assert.deepEqual(parseAnalysis(JSON.stringify(GOOD)), GOOD);
  assert.deepEqual(parseAnalysis("```json\n" + JSON.stringify(GOOD) + "\n```"), GOOD);
});

test("bad answers are refused with a clear reason", () => {
  assert.throws(() => parseAnalysis(""), /empty/);
  assert.throws(() => parseAnalysis("Sure! Here is the summary..."), /not valid JSON/);
  assert.throws(() => parseAnalysis(JSON.stringify({ ...GOOD, riskScore: 150 })), /riskScore/);
  assert.throws(() => parseAnalysis(JSON.stringify({ ...GOOD, riskScore: 40.5 })), /riskScore/);
  assert.throws(() => parseAnalysis(JSON.stringify({ ...GOOD, plan: { ...GOOD.plan, goals: [] } })), /plan.goals/);
  assert.throws(() => parseAnalysis(JSON.stringify({ ...GOOD, medication: "x" })), /wrong shape/);
});

// ---- the prompt ----
test("the prompt holds the scores, roles and rules, and only the text it is given", () => {
  const [system, user] = buildPrompt({
    assessment: { phq9Total: 14, phq9Label: "Moderate", gad7Total: 9, gad7Label: "Mild", selfHarm: 1 },
    messages: [
      { senderRole: "patient", text: "[PATIENT] sleeps badly" },
      { senderRole: "doctor", text: "Thanks [PATIENT]" },
    ],
    currentPlan: null,
    specialization: "Psychiatry",
  });
  assert.match(system.content, /Never suggest any medication/);
  assert.match(system.content, /Never give a diagnosis/);
  assert.match(user.content, /PHQ-9 \(depression\): 14 of 27, Moderate/);
  assert.match(user.content, /Self-harm question answered above 0: yes/);
  assert.match(user.content, /Patient: \[PATIENT\] sleeps badly\nDoctor: Thanks \[PATIENT\]/);
  assert.match(user.content, /first visit/);
});

test("a very long chat keeps its end", () => {
  const messages = Array.from({ length: 2000 }, (_, i) => ({ senderRole: "patient", text: `message number ${i}` }));
  const [, user] = buildPrompt({ assessment: null, messages, currentPlan: null, specialization: "" });
  assert.match(user.content, /earlier messages cut/);
  assert.match(user.content, /message number 1999/);
  assert.ok(user.content.length < MAX_CHAT_CHARS + 2000);
});

// ---- medication check ----
test("medication words in the plan are found", () => {
  assert.equal(planMentionsMedication(GOOD.plan), false);
  for (const words of ["Take sertraline daily", "Ask about a prescription", "50mg at night", "Try SSRIs", "a sleeping pill"]) {
    assert.equal(planMentionsMedication({ ...GOOD.plan, careSteps: [words] }), true, words);
  }
  assert.equal(planMentionsMedication({ ...GOOD.plan, goals: ["Feel less drugged by tiredness"] }), false, "whole words only");
});

// ---- the HTTP call ----
test("the request asks for our JSON shape and only no-data providers", async () => {
  let sent;
  const fakeFetch = async (url, init) => {
    sent = { url, init, body: JSON.parse(init.body) };
    return { ok: true, json: async () => ({ model: "m-used", choices: [{ message: { content: "{}" } }], usage: { total_tokens: 5 } }) };
  };
  const call = makeLlmClient(llmConfig({ ...KEYS, NODE_ENV: "development" }), fakeFetch);
  const out = await call([{ role: "user", content: "hi" }]);
  assert.equal(sent.url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(sent.init.headers.Authorization, "Bearer k");
  assert.equal(sent.body.response_format.type, "json_schema");
  assert.equal(sent.body.response_format.json_schema.strict, true);
  assert.deepEqual(sent.body.provider, { data_collection: "deny", zdr: true });
  assert.deepEqual(out, { content: "{}", usage: { total_tokens: 5 }, model: "m-used" });
});

test("a provider error gives a short error, never the prompt", async () => {
  const fakeFetch = async () => ({ ok: false, status: 429, text: async () => "rate limited " + "x".repeat(1000) });
  const call = makeLlmClient(llmConfig({ ...KEYS }), fakeFetch);
  await assert.rejects(() => call([{ role: "user", content: "secret chat" }]), (err) => {
    assert.match(err.message, /answered 429/);
    assert.ok(err.message.length < 400);
    assert.ok(!err.message.includes("secret chat"));
    return true;
  });
});

test("a slow provider times out", async () => {
  const fakeFetch = (url, { signal }) =>
    new Promise((_, reject) => signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
  const call = makeLlmClient({ ...llmConfig({ ...KEYS }), timeoutMs: 50 }, fakeFetch);
  await assert.rejects(() => call([]), /did not answer within/);
});
