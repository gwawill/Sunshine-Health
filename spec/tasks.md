# Tasks — AI-assisted mental health care

Status: Approved by the user on 2026-12-26
Date: 2026-12-26. Updated 2026-12-27: MongoDB replaced by PostgreSQL on Supabase (new task T02). TypeScript dropped: all new code is JavaScript (old T06 removed).
Other files: `spec.md` (what and why), `design.md` (how)

This list replaces the old 15-step plan.

## How to use this list

- One task is one step. One step is one commit.
- All work happens on the `main` branch. We do not make new branches.
- Do the tasks in order. Each one says what it needs first.
- Before a task: say what it will do. After it: report, give the commit message, stop.
- The user commits by hand.
- Every task ends with the **regression check** below,
  plus the checks written in the task.
- If a task needs more work than written here, stop and say so.

## Regression check (after every task)

Run the app and check that these still work:

1. Register and log in.
2. Apply as a doctor. The admin approves it.
3. Check availability and book an appointment.
4. The doctor accepts and rejects an appointment.
5. Notifications: see them, mark as seen, delete seen.
6. The admin lists users and doctors.

From T07 on, step 3 includes the assessment.

---

## Phase 0 — Plan

### T00 — Write the plan files

- Files: `spec/spec.md`, `spec/design.md`, `spec/tasks.md`
- Check: the user reads and approves them.
- Done when: the user agrees with the decisions in `spec.md` B9. (Done 2026-12-26.)

---

## Phase 1 — Groundwork (no visible change)

### T01 — Server start-up and tests

- Needs: T00
- Do:
  - Add `config/env.js`. It checks the `.env` keys at start-up.
  - `server.js` uses `http.createServer(app)`, ready for Socket.IO later.
  - Add `GET /api/v1/health`. It reports the database status.
  - Add `"test": "node --test"` to `server/package.json`.
  - Add `server/.env.example`.
- Check:
  - `npm test` runs and passes.
  - With a missing `.env` key, the server stops with a clear message.
  - With no database reachable, `/api/v1/health` answers 503 "down"
    within a few seconds.
- Not checked here: health "up" and the regression check. Today's app only
  works with MongoDB, and we no longer use MongoDB (decided 2026-12-27).
  Both checks run in T02, on PostgreSQL.
- Spec: rule A1, A8.

### T02 — Move from MongoDB to PostgreSQL (Supabase)

This is the biggest groundwork task. The database switch must happen in one
commit, so the app never runs half on MongoDB and half on PostgreSQL.

- Needs: T01
- Before: the user creates a Supabase project for development and tests,
  and puts its session pooler URL in `server/.env` as `DATABASE_URL`.
- Do:
  - Add Prisma to `server/`. Check the current Prisma docs for the setup
    it recommends with Supabase.
  - `prisma/schema.prisma` with the current tables: `User`, `Doctor`,
    `Booking`, `Notification` (design 5.2). Create the first migration.
  - Lock down Supabase (design 5.0): turn on RLS on every table in the
    migration. The user turns off the Data API in the Supabase settings.
  - `lib/db.js` (one shared Prisma client) and `lib/legacyShape.js`
    (old answer shape: `_id`, `doctorInfo`, `userInfo`, notification arrays).
  - Rewrite the three controllers to use Prisma. Same routes, same answers.
    (`authMiddleware` needs no change. It only reads the login token.)
  - Booking loads the doctor from the database (moved here from T03,
    because the new booking table needs the real doctor id).
  - Health checks the database with a simple query.
  - `.env` key: `DATABASE_URL` replaces `MONGO_URL`.
  - Remove `mongoose`, the old `Models/` files and `database/db.js`.
  - Unit tests for `legacyShape.js`.
- Check:
  - `npx prisma migrate deploy` works on the development project.
  - `/api/v1/health` answers 200 "up" (moved here from T01).
  - The Supabase Data API cannot read our tables.
  - The API regression script passes for every feature in rule A1.
    (This is also T01's regression check.)
  - The old client works with the new server, by hand: every step of
    the regression check.
  - No `mongoose` import is left in `server/`.
- Spec: rule A1, A3, A6. Design 5.0, 5.1, 5.2.

### T03 — Role and ownership checks

- Needs: T02
- Do:
  - Add `middleware/requireRole.js`. `authMiddleware` also sets `req.userId`.
  - Admin routes become admin only.
  - The two notification routes need a login.
    Update `client/src/api/api.js` to send the token for them.
  - `updateAppointmentStatus`: doctor only, own bookings only.
    A doctor can only set `approved` or `rejected`. Later statuses
    (`completed`, `missed`) are set by the app, never by hand.
- Check:
  - A patient token on `/admin/getAllUser` gets 403.
  - A doctor cannot change another doctor's booking (403).
  - Notification routes without a token get 401.
  - Regression check, using the real client.
- Spec: FR-020, rule A3. Design 7.1.

### T04 — Encryption and audit log

- Needs: T02
- Do:
  - `lib/crypto.js` with AES-256-GCM, and the Prisma helper that encrypts and decrypts fields.
  - `AuditLog` table (with the insert-only trigger) and `lib/audit.js`.
  - Unit tests: encrypt then decrypt gives the same text;
    a changed value fails to decrypt; a missing key stops start-up.
- Check: `npm test` passes. Regression check.
- Spec: FR-013, FR-014. Design 5.10, 7.3, 7.6.

### T05 — Scoring and risk rules

- Needs: T01
- Do:
  - `lib/scoring.js` and `lib/risk.js`, as pure functions.
  - Unit tests for every label edge (4/5, 9/10, 14/15, 19/20 for PHQ-9;
    4/5, 9/10, 14/15 for GAD-7), bad input, question 9 above 0,
    severe scores, check-in risk, risk level from a score.
- Check: `npm test` passes. Regression check.
- Spec: Story 1, 2. FR-001, FR-003, FR-004. Design 7.2.

---

## Phase 2 — Assessment and safety at booking (P1)

### T06 — Assessment API

- Needs: T03, T04, T05
- Do:
  - `Assessment` table (answers encrypted).
  - `GET /care/assessments/current` and `POST /care/assessments`.
  - No alert yet. Just save `highRisk`.
- Check:
  - `curl` a valid assessment: totals and labels are right.
  - Bad answers get 422.
  - A second call within 14 days returns the same assessment as current.
  - Answers look like `v1:...` in the database.
  - Regression check.
- Spec: Story 1. FR-001, FR-002.

### T07 — Booking with the assessment

- Needs: T06
- Do:
  - `AssessmentForm.jsx` and `CrisisBanner.jsx`, shown in `BookingPage`
    before "Book Now". Skipped when a valid assessment exists.
  - Booking requires a valid `assessmentId` that belongs to the patient.
  - Booking saves `startAt` and `endAt`.
  - `scripts/backfillStartAt.js` fills `startAt` and `endAt` on old bookings.
- Check:
  - Book with a new form. Book again within 14 days: form is skipped.
  - A high-risk answer shows the 988 banner at once.
  - Booking without an assessment gets 422.
  - Backfill script runs and old bookings still show in both lists.
  - Regression check.
- Spec: Story 1, 2 (banner part). FR-005, FR-006.

### T07a — Database connection settings

Added 2026-12-27, after T06 and T07 showed slow requests.

- Needs: T07
- Why: the first connection to Supabase takes about 3 seconds, and Prisma
  gave up starting a transaction after 2 seconds. Connections had no time
  limit, and a dropped connection was not logged.
- Do (in `lib/db.js` and `lib/dbConfig.js`, values can be changed in `.env`):
  - Use our own `pg` pool. Keep idle connections for 5 minutes, keep at
    least 1 open, at most 5 per process (Supabase limits the total).
  - Give up connecting after 10 seconds instead of waiting forever.
  - Log a dropped connection. The server keeps running.
  - Transactions may wait 10 seconds to start (was 2).
  - `prisma.$disconnect()` also closes the pool, so scripts exit.
- Check:
  - Unit tests for the settings.
  - A transaction right after start-up works.
  - Killing the server's database connection from outside does not crash it,
    and the next request still works.
  - Scripts (backfill) exit by themselves.
  - Regression check.
- Found while checking: most slow requests are NOT caused by connections.
  Each query takes about 0.32 s, because the development database is in
  Supabase's US East region, far from the development PC. A request with
  7 queries takes over 2 s. The pool change did not change this (10 of 77
  requests over 1 s before and after). The fix is to run the server in the
  same region as the database in production (see T26), and to cut queries
  per request where it matters (T24).

### T08 — Doctor sees the assessment

- Needs: T07
- Do:
  - `GET /care/bookings/:id/assessment` (own bookings only).
  - `AssessmentBadge.jsx` in the old `DoctorAppointments` table:
    totals, labels, red flag for high risk.
- Check: the doctor sees scores. Another doctor gets 403. Regression check.
- Spec: Story 3 (items 1, 3, 4).

### T08a — Password rule and making an admin

Added 2026-12-27, from bugs the user found while testing.

- Needs: T08
- Why: the register page refused symbols and its rule differed from the
  server's. The login page used the same strength rule, so some users could
  not even press "Login". The server's message said "greater than 6" while
  6 was allowed. And there was no way to make an admin (the old trick of
  sending `isAdmin: true` at register was closed in T02).
- Do:
  - One rule, judged by the server (`server/lib/password.js`) and repeated
    on the register page (`client/src/utils/passwordRule.js`): at least
    8 characters, a letter and a number, symbols allowed, at most 72 bytes
    (bcrypt ignores the rest).
  - Login checks only that a password was typed.
  - Register and login refuse values that are not text (422, not 500).
  - `server/scripts/makeAdmin.js <email> [--remove]`: gives or takes the
    admin role. Writes an audit log entry. The person registers first,
    then refreshes the page after the script runs.
  - First admin by seed, not by migration (a migration is committed to
    git and runs in every environment, so it must never hold an account):
    `npm run db:setup` applies the migrations, then `scripts/seed.js`
    creates or promotes the admin from `ADMIN_EMAIL`, `ADMIN_NAME` and
    `ADMIN_PASSWORD` in `server/.env`. Safe to run again. Audit logged.
- Check: server and client unit tests for the rule and the seed plan; API
  checks; both scripts tested on the real database (create, run again,
  weak password, promote an existing user, grant, remove).

---

## Phase 3 — Live events and alerts (P1)

### T09 — Socket.IO and live notifications

- Needs: T01
- Do:
  - `socket/index.js`: login check on connect, personal room `user:<id>`.
  - `lib/realtime.js` (in-process for now) and `lib/notify.js`.
  - Existing controllers use `notify()`, so notifications also arrive live.
  - `client/src/lib/socket.js`. The bell count updates without a page reload.
- Check:
  - A connection without a token is refused.
  - Book in one browser. The doctor's bell updates in another browser.
  - Regression check.
- Spec: Story 7 (live part). Design 8.8, 9.5.

### T10 — High-risk alert at booking

- Needs: T08, T09
- Do:
  - `Alert` and `AlertSend` tables, and `lib/alerts.js` (create, acknowledge).
  - A high-risk booking creates an alert for the booked doctor:
    live pop-up and in-app notification. (Email comes in T12.)
  - `GET /alerts` and `POST /alerts/:id/acknowledge`.
  - `AlertPopup.jsx` and `AlertList.jsx` in `Layout`.
- Check:
  - High-risk booking: the alert is saved first, then the doctor sees the pop-up.
  - Acknowledge clears it and writes an audit entry.
  - A different doctor cannot acknowledge it (403).
  - Regression check.
- Spec: Story 2 (item 4), Story 7 (items 1, 2, 5, 8). FR-018.

### T11 — RabbitMQ and the worker process

- Needs: T01
- Do:
  - `lib/queue.js`: connect, publish, consume, retry with wait queues.
  - `worker/index.js` with a test job.
  - `lib/realtime.js` now also uses the `realtime` fanout exchange,
    so the worker and scheduler can send live events.
  - `/health` also reports RabbitMQ.
  - Add `npm run worker`.
  - Write down in `README.md` how to install RabbitMQ without Docker.
- Check:
  - A test job goes from the api to the worker and back as a live event.
  - A job that always fails is retried, then ends up failed.
  - Stop and start RabbitMQ: queued jobs are still there.
  - Regression check.
- Spec: rule A6. Design 8.8, 8.9.

### T12 — Email for alerts

- Needs: T10, T11
- Do:
  - `lib/mailer.js` and `worker/jobs/sendEmail.js`.
  - Alerts also queue an email. Templates hold no PHI.
- Check:
  - A high-risk booking sends an email (use a test SMTP inbox).
  - Read the email: no name, no score, no chat text.
  - Regression check.
- Spec: Story 7 (items 2, 4). FR-019.

### T13 — Scheduler and alert timers

- Needs: T12
- Do:
  - `scheduler/index.js` and `scheduler/tasks/alertTimers.js`.
  - Resend at 15 minutes. Admin at 30 minutes. Admin resend every 15 minutes.
  - Add `npm run scheduler`.
  - Unit tests with a fake clock for each stage.
- Check:
  - `npm test` passes.
  - With timers set to 1 and 2 minutes for testing:
    resend happens, then the admin gets the alert.
  - Restart the scheduler mid-way: the next stage still happens.
  - Regression check.
- Spec: Story 7 (items 6, 7, 9). FR-018. Design 8.6.

---

## Phase 4 — Chat and session analysis (P1)

### T14 — Appointment chat

- Needs: T07, T09
- Do:
  - `ChatMessage` table (text encrypted).
  - Socket events `chat:join`, `chat:message`, `chat:presence`.
  - Rules: approved booking, inside the time window, both people present.
  - `GET /care/chat/:bookingId/messages`.
  - `ChatRoom.jsx` at `/chat/:bookingId`. Links from both appointment lists.
- Check:
  - Outside the time window, join is refused.
  - With one person present, sending is refused.
  - With both present, messages arrive live and are encrypted in the database.
  - A third user cannot join.
  - Regression check.
- Spec: Story 4 (items 1–5). FR-007.

### T15 — Ending the chat

- Needs: T13, T14
- Do:
  - `endChat()` in one place.
  - `chat:finish` (doctor only) and `scheduler/tasks/chatTimeouts.js`.
  - Status `completed` or `missed`. Both lists show the new statuses.
  - Create `SessionAnalysis` (`queued`) and publish the job.
    The worker job is only a stub in this task.
- Check:
  - Finish: status `completed`, one analysis created, one job queued.
  - Time runs out with no messages: status `missed`, no job.
  - Finish and time-out at once: still only one analysis.
  - Old pages show `completed` and `missed` without errors.
  - Regression check.
- Spec: Story 4 (items 6–8). FR-008, FR-009. Design 6, 8.3.

### T16 — PHI removal

- Needs: T01
- Do:
  - `lib/redact.js` (known values, then patterns).
  - `server/test/fixtures/phi-chats.json` with fake PHI.
  - Unit tests: nothing from the fixtures survives; normal words are kept.
- Check: `npm test` passes. Regression check.
- Spec: FR-011, SC-005. Design 7.4.

### T17 — Session analysis in the worker

- Needs: T04, T15, T16
- Do:
  - `llm/client.js` (BAA check), `llm/prompt.js`, `llm/schema.js`.
  - `worker/jobs/sessionAnalysis.js`, as in design 8.4.
  - `Settings` table with the default threshold.
  - Medication word check. Risk level from the threshold.
  - Audit entry for every call. Retry, then the `failed` path.
  - High risk creates an alert with `source: session` (no live pop-up).
  - Unit tests with a fake LLM: good answer, bad JSON, medication words,
    high risk, BAA flag off.
- Check:
  - `npm test` passes.
  - A real chat gives a `ready` analysis within 5 minutes.
  - Log the request body once in a test run: no PHI in it.
  - Audit entry has role, model and redaction count, and no text.
  - Regression check.
- Spec: Story 5. FR-010–FR-013, FR-015. SC-004, SC-005.

### T18 — Doctor review

- Needs: T17
- Do:
  - `TreatmentPlan` and `PlanTask` tables.
  - `GET /care/analyses`, `GET /care/analyses/:id`, `POST /care/analyses/:id/review`.
  - `ReviewList.jsx` and `ReviewPage.jsx`. Medication warning.
    Empty form when the analysis failed.
  - Approving acknowledges the session's high-risk alert.
  - `scheduler/tasks/reviewDeadlines.js`: 24 hours late → admin alert.
- Check:
  - Approve as is, and approve with edits: a new plan version each time.
  - Risk mark is saved.
  - The high-risk alert closes on approval.
  - With the deadline set to 2 minutes for testing, the admin is alerted.
  - Regression check.
- Spec: Story 6. FR-016, FR-017.

---

## Phase 5 — Between visits (P2)

### T19 — Patient plan screen

- Needs: T18
- Do:
  - `GET /care/plan` and `POST /care/plan/tasks/:taskId/done`.
  - `MyPlan.jsx` at `/my-plan`, with a menu item.
  - "Your plan is ready" notification on approval.
- Check:
  - Before approval the patient sees no plan.
  - After approval they see all five parts and can tick tasks.
  - Regression check.
- Spec: Story 8 (items 1–3). FR-016.

### T20 — Reminders, weekly check-in and disengagement

- Needs: T13, T19
- Do:
  - `CheckIn` table and `POST /care/checkins`.
  - `CheckInForm.jsx` inside `MyPlan`. Crisis banner on high risk.
  - High-risk check-in creates an alert with a live pop-up.
  - Scheduler tasks: `taskReminders`, `checkInPrompts`, `disengagement`.
- Check:
  - Mood 1, or self-harm above 0: banner and doctor alert.
  - Only one check-in per week.
  - With short test times: reminders arrive; two missed weeks tell the doctor.
  - Regression check.
- Spec: Story 8 (items 4–7). FR-021.

### T21 — Follow-up and referral

- Needs: T18
- Do:
  - `POST /care/bookings/:id/follow-up` (starts `approved`).
  - `POST /care/bookings/:id/referral` (starts `pending`).
  - `POST /care/referrals/:bookingId/confirm` for the patient.
  - Buttons on `ReviewPage`. Confirm button in the patient's list.
  - The new doctor can see the scores and current plan.
- Check:
  - The follow-up shows as approved in both lists.
  - The referral waits for the patient, then shows for the new doctor.
  - Availability rules still apply to both.
  - Regression check.
- Spec: Story 9. FR-022.

### T22 — Admin safety dashboard

- Needs: T18, T20
- Do:
  - The `/admin/safety/*` routes.
  - `SafetyDashboard.jsx` at `/admin/safety`: right/wrong counts,
    threshold setting, locked question 9 rule, audit log, overdue reviews,
    open alerts with acknowledge.
- Check:
  - Changing the threshold writes an audit entry and affects the next analysis.
  - A doctor gets 403 on these routes.
  - Regression check.
- Spec: Story 10. FR-023.

---

## Phase 6 — Progress, speed and production (P3)

### T23 — Doctor progress view

- Needs: T20
- Do:
  - `GET /care/patients/:patientId/progress`.
  - `PatientProgress.jsx`: score trend lines (SVG), moods, task completion.
  - Show the trend and current plan next to each booking (story 3 item 2).
- Check: data matches the database. Other doctors get 403. Regression check.
- Spec: Story 3 (item 2), Story 11.

### T24 — Speed: indexes and cache

- Needs: T21
- Do:
  - Measure p95 with `autocannon` first. Save the numbers.
  - Add the indexes and `lib/cache.js`, as in design 11.
  - Measure again. Write both numbers in `README.md`.
- Check: both measurements are real runs. Regression check.
- Spec: Story 12 (item 1).

### T25 — PM2 and worker scaling

- Needs: T17
- Do:
  - `ecosystem.config.cjs` with all processes.
  - `scaler/index.js`, as in design 12.3. Unit test for the math.
- Check:
  - Queue 30 fake jobs: worker count goes up. Empty queue: it goes down.
  - Kill a worker: PM2 restarts it.
  - Regression check.
- Spec: Story 12 (item 2).

### T26 — Blue/green release with rollback

- Needs: T25
- Do:
  - `deploy/nginx.conf` (with WebSocket headers) and `deploy/deploy.js`.
  - Release steps written in `README.md`.
- Check:
  - Release a good version: no failed requests while switching.
  - Release a version whose `/health` fails: it rolls back by itself.
  - An open chat reconnects after the switch.
  - Regression check.
- Spec: Story 12 (item 3). Design 12.4.

---

## Phase 7 — Browser tests and docs (last)

### T27 — Cypress tests

- Needs: T22
- Do:
  - Cypress in `client/`, with a seed script for test users.
  - Tests: booking with assessment, high-risk alert and acknowledge,
    chat and finish, doctor review, patient plan view, role checks.
  - The LLM is a fake in this run.
- Check: all tests pass in a headless run. Regression check.
- Spec: Story 13, rule A8.

### T28 — Docs

- Needs: T27
- Do:
  - Update `README.md`: features, setup, all processes, `.env` keys.
  - Check that the `CLAUDE.md` business logic still matches `spec/spec.md`.
- Check: a fresh setup from the README works. Regression check.

---

## Order at a glance

```
T00 -> T01 -> T02 -> T03 -> T04 -> T05
            -> T06 -> T07 -> T08
            -> T09 -> T10 -> T11 -> T12 -> T13
            -> T14 -> T15 -> T16 -> T17 -> T18
            -> T19 -> T20 -> T21 -> T22
            -> T23 -> T24 -> T25 -> T26
            -> T27 -> T28
```

We do them one by one, in this order, even where two could run side by side.
