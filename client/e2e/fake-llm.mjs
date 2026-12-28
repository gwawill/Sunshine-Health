// A fake AI server for the browser tests (task T25).
// It answers like OpenRouter's /chat/completions, always with the same
// summary and plan, so the tests make no real AI calls and cost nothing.
// Usage: node fake-llm.mjs <port>
import http from "node:http";

const port = Number(process.argv[2] || 8092);

export const FAKE_ANALYSIS = {
  summary: "The patient talked about poor sleep and stress at work. They walk most days. No thoughts of self-harm.",
  riskScore: 30,
  riskReasons: ["Poor sleep", "Work stress"],
  plan: {
    goals: ["Sleep 7 hours most nights", "Feel calmer at work"],
    // The last task has a blank the AI made up, like a real AI once did.
    // The doctor must fix it before approving (care-flow.cy.js).
    patientTasks: ["Walk for 20 minutes", "Bed by 22:30", "If you feel unsafe, contact [PHONE] right away."],
    careSteps: ["Check sleep at the next visit"],
    nextAppointmentInDays: 14,
    warningSigns: ["Not sleeping at all for two nights"],
  },
};

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.method === "POST" && req.url.endsWith("/chat/completions")) {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(
          JSON.stringify({
            model: "e2e/fake-model",
            choices: [{ message: { role: "assistant", content: JSON.stringify(FAKE_ANALYSIS) } }],
            usage: { prompt_tokens: 1, completion_tokens: 1 },
          })
        );
      }
      res.writeHead(404);
      res.end();
    });
  })
  .listen(port, () => console.log(`fake AI on ${port}`));
