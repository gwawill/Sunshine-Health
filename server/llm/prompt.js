// Builds what we send to the AI (design 8.4). Pure: easy to test.
//
// Everything in it must already be free of PHI (lib/redact.js).
// We send: the PHQ-9 / GAD-7 totals and labels, the chat with PHI removed,
// the current plan if there is one, and the doctor's specialization.

const SYSTEM = `You help a mental health doctor after a chat with a patient.
You write a draft. The doctor checks and changes it before the patient sees it.

Rules:
- Use plain, kind, simple words.
- Never suggest any medication, dose, or prescription.
- Never give a diagnosis.
- Use only what is in the chat and the scores. Do not invent facts.
- Names and details were replaced by tags like [PATIENT] or [PHONE]. Keep the tags; do not guess what they hide.
- If there is a current plan, change it where needed. Do not start again from nothing.
- riskScore is the risk of self-harm or a crisis: 0 means none, 100 means very high.
  Any mention of self-harm, suicide, or being unsafe must give a high score.

Answer with JSON only, in exactly this shape:
{"summary": "...", "riskScore": 0, "riskReasons": ["..."],
 "plan": {"goals": ["..."], "patientTasks": ["..."], "careSteps": ["..."],
          "nextAppointmentInDays": 14, "warningSigns": ["..."]}}`;

// At most this many characters of chat go to the AI.
export const MAX_CHAT_CHARS = 20000;

// messages: [{ senderRole, text }] (text already cleaned of PHI)
export const buildPrompt = ({ assessment, messages, currentPlan, specialization }) => {
  const lines = messages.map((m) => `${m.senderRole === "doctor" ? "Doctor" : "Patient"}: ${m.text}`);
  // Keep the end of the chat if it is very long: the end matters most.
  let chat = lines.join("\n");
  if (chat.length > MAX_CHAT_CHARS) chat = `[earlier messages cut]\n${chat.slice(-MAX_CHAT_CHARS)}`;

  const scores = assessment
    ? `PHQ-9 (depression): ${assessment.phq9Total} of 27, ${assessment.phq9Label}.
GAD-7 (anxiety): ${assessment.gad7Total} of 21, ${assessment.gad7Label}.
Self-harm question answered above 0: ${assessment.selfHarm > 0 ? "yes" : "no"}.`
    : "No check-in scores for this visit.";

  const user = `Doctor's specialization: ${specialization || "not given"}

Check-in scores:
${scores}

Current plan: ${currentPlan ? JSON.stringify(currentPlan) : "none (first visit)"}

The chat:
${chat || "(no messages)"}`;

  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: user },
  ];
};
