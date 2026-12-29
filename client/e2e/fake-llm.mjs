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
      // A fake NPI Registry (T27), like https://npiregistry.cms.hhs.gov/api/.
      // NPIs starting with "18" are unknown. Every other NPI is an active
      // psychiatrist named RIVERA with license NY 123456.
      if (req.method === "GET" && req.url.startsWith("/npi/")) {
        const npi = new URL(req.url, "http://x").searchParams.get("number") ?? "";
        res.writeHead(200, { "content-type": "application/json" });
        if (npi.startsWith("18")) return res.end(JSON.stringify({ result_count: 0, results: [] }));
        return res.end(
          JSON.stringify({
            result_count: 1,
            results: [
              {
                number: npi,
                enumeration_type: "NPI-1",
                basic: { first_name: "ANA", last_name: "RIVERA", status: "A" },
                taxonomies: [{ desc: "Psychiatry & Neurology, Psychiatry", primary: true, state: "NY", license: "123456" }],
              },
            ],
          })
        );
      }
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
