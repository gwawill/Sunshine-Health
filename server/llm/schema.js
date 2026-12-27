// The exact answer shape we ask the AI for (design 8.4).
// zod checks the answer. A bad answer counts as a failed try.

import { z } from "zod";

const text = (max) => z.string().trim().min(1).max(max);
const list = (maxItems, maxLen = 300) => z.array(text(maxLen)).min(1).max(maxItems);

export const analysisSchema = z
  .object({
    summary: text(1500),
    riskScore: z.number().int().min(0).max(100),
    riskReasons: list(6),
    plan: z
      .object({
        goals: list(6),
        patientTasks: list(8),
        careSteps: list(8),
        nextAppointmentInDays: z.number().int().min(1).max(90),
        warningSigns: list(8),
      })
      .strict(),
  })
  .strict();

// The same shape as JSON Schema, sent to the AI so it answers in this form.
const stringList = { type: "array", items: { type: "string" } };
export const analysisJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "riskScore", "riskReasons", "plan"],
  properties: {
    summary: { type: "string", description: "Plain-words summary of the chat, at most 150 words." },
    riskScore: { type: "integer", minimum: 0, maximum: 100, description: "Risk of self-harm or crisis, 0 (none) to 100 (very high)." },
    riskReasons: { ...stringList, description: "Short reasons for the risk score, based only on the chat and scores." },
    plan: {
      type: "object",
      additionalProperties: false,
      required: ["goals", "patientTasks", "careSteps", "nextAppointmentInDays", "warningSigns"],
      properties: {
        goals: stringList,
        patientTasks: stringList,
        careSteps: stringList,
        nextAppointmentInDays: { type: "integer", minimum: 1, maximum: 90 },
        warningSigns: stringList,
      },
    },
  },
};

// The AI's text in, a checked object out. Throws a clear error otherwise.
// Some models wrap JSON in ```json fences; those are removed first.
export const parseAnalysis = (raw) => {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("The AI gave an empty answer.");
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let data;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new Error("The AI's answer was not valid JSON.");
  }
  const result = analysisSchema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new Error(`The AI's answer had the wrong shape (${first.path.join(".") || "root"}: ${first.message}).`);
  }
  return result.data;
};
