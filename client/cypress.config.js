// Cypress settings for the browser tests (task T25).
// Run them with: npm run e2e (see e2e/run.mjs). That script starts the
// test servers first and passes the right addresses here.
//
// The tasks below run in Node, not in the browser. They make the test users,
// play the "other person" in a chat, and wait for the AI summary.
// They only ever touch test users (e-mails e2e-...@test.local).
const { defineConfig } = require("cypress");
const path = require("path");
const { io } = require("socket.io-client");

const serverDir = path.resolve(__dirname, "../server");
const fromServer = (name) => require(require.resolve(name, { paths: [serverDir] }));
fromServer("dotenv").config({ path: path.join(serverDir, ".env"), quiet: true });
const { Pool } = fromServer("pg");

const PASSWORD = "secret123";
const TEST_EMAILS = "e2e-%@test.local";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = defineConfig({
  e2e: {
    baseUrl: "http://localhost:8091",
    specPattern: "cypress/e2e/**/*.cy.js",
    supportFile: "cypress/support/e2e.js",
    video: false,
    viewportWidth: 1366,
    viewportHeight: 900,
    defaultCommandTimeout: 10000,
    expose: { apiUrl: "http://localhost:8090/api/v1" },

    setupNodeEvents(on, config) {
      const api = config.expose.apiUrl;
      const db = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2 });

      const call = async (method, url, body, token) => {
        const res = await fetch(api + url, {
          method,
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(`${method} ${url} failed (${res.status}): ${json?.message}`);
        return json;
      };

      // Chat sockets for the "other person", by name.
      const sockets = {};

      on("task", {
        // Makes a new admin, an approved doctor and a patient.
        // The names are unique per run, so tests never see old data.
        async seed() {
          const stamp = Date.now();
          const users = {};
          for (const role of ["admin", "doctor", "patient"]) {
            const email = `e2e-${role}-${stamp}@test.local`;
            const name = `E2E ${role[0].toUpperCase()}${role.slice(1)} ${stamp}`;
            await call("POST", "/auth/register", { name, email, password: PASSWORD });
            users[role] = { email, name, password: PASSWORD };
          }
          await db.query(`UPDATE "User" SET "isAdmin" = true WHERE email = $1 AND email LIKE '${TEST_EMAILS}'`, [users.admin.email]);
          for (const u of Object.values(users)) {
            u.token = (await call("POST", "/auth/login", { email: u.email, password: PASSWORD })).token;
          }
          // The doctor works all day, so a visit "now" is always inside the hours.
          await call(
            "POST",
            "/auth/apply-doctor",
            {
              firstName: "Test",
              lastName: `Doc${stamp}`,
              phoneNumber: "5550100",
              website: "doc.test",
              address: "1 Test Street",
              department: "Mental health",
              specialization: "Psychiatry",
              experience: "5",
              feePerConsultation: 50,
              timings: ["00:00", "23:59"],
            },
            users.doctor.token
          );
          const doctors = (await call("GET", "/admin/getAllDoctors", null, users.admin.token)).data;
          const doctor = doctors.find((d) => d.lastName === `Doc${stamp}`);
          await call("POST", "/admin/changeAccountStatus", { doctorId: doctor._id, status: "approved" }, users.admin.token);
          return { users, doctorId: doctor._id, doctorName: `Test Doc${stamp}` };
        },

        // Moves a test booking to right now, so its chat is open.
        async "db:startBookingNow"(bookingId) {
          const { rowCount } = await db.query(
            `UPDATE "Booking" b SET "startAt" = now() - interval '1 minute', "endAt" = now() + interval '59 minutes'
             FROM "User" u WHERE b.id = $1 AND u.id = b."userId" AND u.email LIKE '${TEST_EMAILS}'`,
            [bookingId]
          );
          if (rowCount !== 1) throw new Error("test booking not found");
          return null;
        },

        // The other person joins a chat. Their messages are kept, so a test can check them.
        async "chat:join"({ name, token, bookingId }) {
          const s = io(new URL(api).origin, { auth: { token }, transports: ["websocket"], reconnection: false, forceNew: true });
          await new Promise((resolve, reject) => {
            s.on("connect", resolve);
            s.on("connect_error", (e) => reject(new Error(`chat connect failed: ${e.message}`)));
          });
          s.received = [];
          s.on("chat:message", (m) => s.received.push(m.text));
          sockets[name] = s;
          const reply = await s.timeout(10000).emitWithAck("chat:join", { bookingId });
          if (!reply.ok) throw new Error(`chat join failed: ${reply.error}`);
          return reply.role;
        },
        async "chat:send"({ name, bookingId, text }) {
          const reply = await sockets[name].timeout(10000).emitWithAck("chat:message", { bookingId, text });
          if (!reply.ok) throw new Error(`chat send failed: ${reply.error}`);
          return null;
        },
        "chat:received"(name) {
          return sockets[name]?.received ?? [];
        },
        "chat:close"(name) {
          sockets[name]?.disconnect();
          delete sockets[name];
          return null;
        },

        // Waits until the worker has the AI summary ready (the fake AI answers at once).
        async waitForAnalysis({ token, bookingId }) {
          for (let i = 0; i < 60; i++) {
            const list = (await call("GET", "/care/analyses", null, token)).data;
            const found = list.find((a) => a.booking?.id === bookingId);
            if (found && found.status === "ready") return found.id;
            if (found && found.status === "failed") throw new Error("the AI summary failed");
            await sleep(1000);
          }
          throw new Error("no AI summary after 60 seconds (is the worker running?)");
        },
      });
      return config;
    },
  },
});
