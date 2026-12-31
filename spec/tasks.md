# Tasks — AI-assisted mental health care

Status: Approved by the user on 2026-12-26
Date: 2026-12-26. Updated 2026-12-31: new Phase 15 (T35 to T37, sign in with Google or Microsoft). Updated 2026-12-29 (landing page): new Phase 12 (T31 and T32, public landing page and its redesign). Updated 2026-12-29 (later): new Phase 11 (T29 and T30, HIPAA safeguards). Updated 2026-12-29: new Phase 10 (T28, a doctor sees patient data only from their time of care). Updated 2026-12-28: new Phase 9 (T27, NPI and license check). Updated 2026-12-27: MongoDB replaced by PostgreSQL on Supabase (new task T02). TypeScript dropped: all new code is JavaScript (old T06 removed). Later the same day: no alert at booking, no live notifications, RabbitMQ moved to Phase 4; Phase 3 onward re-ordered.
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
2. Apply as a doctor, with an NPI and a state license. The admin sees
   the NPI check result and approves it.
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
  requests over 1 s before and after). The fix is to cut queries per
  request where it matters (T22).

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

## Phase 3 — Chat (P1)

Plan changed on 2026-12-27 (user decision):
- No alert when a patient books. The patient sees the crisis line, and the
  doctor sees the red "High risk" tag in their list (T07, T08).
- No live notifications. Notifications show when a page loads, as before.
  The live connection (Socket.IO) is used only for the chat.
- RabbitMQ moves to Phase 4, where the slow AI job needs it.

### T09 — Appointment chat

- Needs: T07
- Do:
  - Socket.IO on the server (`socket/index.js`), used only for the chat.
    Login check when connecting. A bad token is refused.
  - `ChatMessage` table (text encrypted).
  - Socket events `chat:join`, `chat:message`, `chat:presence`.
  - Rules: approved booking, inside the time window, both people present.
  - `GET /care/chat/:bookingId/messages` (the patient or doctor of it only).
  - `ChatRoom.jsx` at `/chat/:bookingId`, using `socket.io-client`.
    Links from both appointment lists.
- Check:
  - A connection without a token is refused.
  - Outside the time window, join is refused.
  - With one person present, sending is refused.
  - With both present, messages arrive live and are encrypted in the database.
  - A third user cannot join.
  - Regression check.
- Spec: Story 4 (items 1–5). FR-007.

### T10 — Ending the chat

- Needs: T09
- Do:
  - `endChat()` in one place.
  - `chat:finish` (doctor only). The patient can leave, but cannot end it.
  - A small timer inside the server (`lib/timers.js`, every minute) ends
    chats whose time has run out. Later timers are added to it.
  - Status `completed` (messages were sent) or `missed` (no messages).
    Both lists show the new statuses.
- Check:
  - Finish: status `completed`.
  - A patient cannot finish (refused).
  - Time runs out with messages: `completed`. Without: `missed`.
  - Finish and time-out at once: ended only once.
  - Old pages show `completed` and `missed` without errors.
  - Regression check.
- Spec: Story 4 (items 6–8). FR-008, FR-009. Design 6, 8.3.
- Found while checking: the session pooler (port 5432) allows only 15
  connections, and it filled up during testing. The app now uses the
  transaction pooler (port 6543); migrations still use port 5432
  (design 5.0).

---

## Phase 4 — AI summary after the chat (P1)

### T11 — RabbitMQ and the worker process

- Needs: T01
- Before: the user creates a cloud RabbitMQ (for example CloudAMQP, on
  Google Cloud or Azure, not AWS) and puts its URL in `server/.env` as
  `RABBITMQ_URL`.
- Do:
  - `lib/queue.js`: connect, publish, consume, retry with wait queues.
  - `worker/index.js` with a test job. Add `npm run worker`.
  - `/health` also reports RabbitMQ.
- Check:
  - A test job goes from the server to the worker.
  - A job that always fails is retried, then ends up failed.
  - Restart the worker: queued jobs are still there.
  - Regression check.
- Spec: rule A6. Design 8.9.

### T12 — PHI removal

- Needs: T01
- Do:
  - `lib/redact.js` (known values, then patterns).
  - `server/test/fixtures/phi-chats.json` with fake PHI.
  - Unit tests: nothing from the fixtures survives; normal words are kept.
- Check: `npm test` passes. Regression check.
- Spec: FR-011, SC-005. Design 7.4.

### T13 — Session analysis in the worker

- Needs: T04, T10, T11, T12
- Do:
  - When a chat ends as `completed`, create a `SessionAnalysis` (`queued`)
    and put one job on the queue.
  - `llm/client.js` (BAA check), `llm/prompt.js`, `llm/schema.js`.
  - `worker/jobs/sessionAnalysis.js`, as in design 8.4. The LLM gets the
    chat (PHI removed) and the PHQ-9 / GAD-7 scores and labels.
  - `Settings` table with the default threshold.
  - Medication word check. Risk level from the threshold.
  - Audit entry for every call. Retry, then the `failed` path.
  - When ready: the doctor gets a notification "A chat summary is ready to
    review". When failed: a notification to write it by hand.
  - Unit tests with a fake LLM: good answer, bad JSON, medication words,
    high risk, BAA flag off.
- Check:
  - `npm test` passes.
  - A real chat gives a `ready` analysis within 5 minutes, and the doctor
    sees the notification.
  - Log the request body once in a test run: no PHI in it.
  - Audit entry has role, model and redaction count, and no text.
  - Regression check.
- Spec: Story 5. FR-010–FR-013, FR-015. SC-004, SC-005.
- Done with OpenRouter (development only, spec B10 decision 6).
  Also: if the queue is down when a chat ends, the timer sends the job
  again later (lib/analysisStart.js), so an AI summary is never lost.

### T14 — Doctor review

- Needs: T13
- Do:
  - `TreatmentPlan` and `PlanTask` tables.
  - `GET /care/analyses`, `GET /care/analyses/:id`, `POST /care/analyses/:id/review`.
  - `ReviewList.jsx` and `ReviewPage.jsx`. Medication warning.
    Empty form when the analysis failed.
  - On approve: the patient gets a notification "Your plan is ready".
- Check:
  - Approve as is, and approve with edits: a new plan version each time.
  - Risk mark is saved.
  - The patient's notification arrives only after approval.
  - Regression check.
- Spec: Story 6 (items 1–3, 6). FR-016.

---

## Phase 5 — Alerts (P1)

### T15 — Alerts and acknowledge

- Needs: T14
- Do:
  - `Alert` and `AlertSend` tables, and `lib/alerts.js` (create, acknowledge).
  - A high-risk AI result creates an alert for the doctor:
    in-app notification and email (no live pop-up).
  - Email: `lib/mailer.js` and `worker/jobs/sendEmail.js`. No PHI in emails.
    For testing, a test inbox (for example Mailtrap).
  - The doctor's review of that chat counts as the acknowledgement.
  - `GET /alerts` and `POST /alerts/:id/acknowledge`. `AlertList.jsx` page.
- Check:
  - High-risk result: the alert is saved first, then the notification
    and the email are sent.
  - Read the email: no name, no score, no chat text.
  - Approving the review closes the alert, with an audit entry.
  - A different doctor cannot acknowledge it (403).
  - Regression check.
- Spec: Story 6 (item 5), Story 7. FR-018, FR-019.

### T16 — Alert timers and the review deadline

- Needs: T15
- Do:
  - Add to `lib/timers.js`: resend at 15 minutes, admin at 30 minutes,
    admin reminder every 15 minutes until someone acknowledges.
  - Review not done 24 hours after the chat: the admin is told.
  - Unit tests with a fake clock for each stage.
- Check:
  - `npm test` passes.
  - With timers set to 1 and 2 minutes for testing:
    resend happens, then the admin gets the alert.
  - Restart the server mid-way: the next stage still happens.
  - With the review deadline set to 2 minutes for testing, the admin is told.
  - Regression check.
- Spec: Story 6 (item 4), Story 7 (items 6, 7, 9). FR-017, FR-018. Design 8.6.

---

## Phase 6 — Between visits (P2)

### T17 — Patient plan screen

- Needs: T14
- Do:
  - `GET /care/plan` and `POST /care/plan/tasks/:taskId/done`.
  - `MyPlan.jsx` at `/my-plan`, with a menu item.
- Check:
  - Before approval the patient sees no plan.
  - After approval they see all five parts and can tick tasks.
  - Regression check.
- Spec: Story 8 (items 1–3). FR-016.

### T18 — Reminders, weekly check-in and disengagement

- Needs: T16, T17
- Do:
  - `CheckIn` table and `POST /care/checkins`.
  - `CheckInForm.jsx` inside `MyPlan`. Crisis banner on high risk.
  - High-risk check-in creates an alert (notification and email).
  - Timers: daily task reminders, weekly check-in prompt, disengagement.
- Check:
  - Mood 1, or self-harm above 0: banner and doctor alert.
  - Only one check-in per week.
  - With short test times: reminders arrive; two missed weeks tell the doctor.
  - Regression check.
- Spec: Story 8 (items 4–7). FR-021.

### T19 — Follow-up and referral

- Needs: T14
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

### T20 — Admin safety dashboard

- Needs: T16, T18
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

## Phase 7 — Progress and speed (P3)

### T21 — Doctor progress view

- Needs: T18
- Do:
  - `GET /care/patients/:patientId/progress`.
  - `PatientProgress.jsx`: score trend lines (SVG), moods, task completion.
  - Show the trend and current plan next to each booking (story 3 item 2).
- Check: data matches the database. Other doctors get 403. Regression check.
- Spec: Story 3 (item 2), Story 11.

### T22 — Speed: indexes and cache

- Needs: T19
- Do:
  - Measure p95 with `autocannon` first. Save the numbers.
  - Add the indexes and `lib/cache.js`, as in design 11.
  - Cut database calls per request where it matters (each call costs
    about 0.32 s from far away, see T07a).
  - Measure again. Write both numbers in `README.md`.
- Check: both measurements are real runs. Regression check.
- Spec: Story 12 (item 1).

---

## Phase 8 — Browser tests and docs (last)

The old T23 (PM2, timer process, worker scaling) and T24 (blue/green
release) were removed on 2026-12-28: deployment is out of scope.

### T25 — Cypress tests

- Needs: T20
- Do:
  - Cypress in `client/`, with a seed script for test users.
  - Tests: booking with assessment, chat and finish, AI summary (fake LLM),
    doctor review, patient plan view, high-risk alert and acknowledge,
    role checks.
- Check: all tests pass in a headless run. Regression check.
- Spec: Story 13, rule A8.

### T26 — Docs

- Needs: T25
- Do:
  - Update `README.md`: features, setup, the server and the worker, `.env` keys.
  - Check that the `CLAUDE.md` business logic still matches `spec/spec.md`.
- Check: a fresh setup from the README works. Regression check.

## Phase 9 — Real provider checks (added 2026-12-28)

Today anyone can apply as a doctor with any name. The admin has nothing
real to check. This phase adds the two US standards (spec B11, item 2):

- **NPI** (National Provider Identifier): a public 10-digit number that
  every US health provider has.
- **State license**: the license type, state and number that allow the
  person to practise.

### T27 — NPI and license check for doctor applications

- Needs: T26
- Do:
  - Database: new fields on `Doctor`, all optional so old rows still load:
    `npi` (text, unique), `licenseType`, `licenseState` (2 letters),
    `licenseNumber`, `licenseExpiresAt` (date), and the check result:
    `npiCheck` (`match` / `mismatch` / `not-found` / `error`),
    `npiCheckNote` (why, in plain words), `npiCheckedAt`.
  - License types to pick from: psychiatrist (MD or DO), psychologist
    (PhD or PsyD), clinical social worker (LCSW), counselor (LPC),
    marriage and family therapist (LMFT), psychiatric nurse practitioner
    (PMHNP). In mental health, many providers are not "doctors".
  - Apply form (`ApplyDoctor.jsx`): the new fields, with short help text.
  - Server checks on apply: the NPI has 10 digits and a correct check
    digit (the standard NPI formula), the state is a real US state, the
    expiry date is in the future, and the NPI is not used by another
    account.
  - Automatic NPI lookup: the server asks the public NPI Registry
    (`https://npiregistry.cms.hhs.gov/api/?version=2.1&number=...`,
    free, no key). It sends only the NPI, never patient data.
    It checks that:
    1. the NPI exists and is active,
    2. it belongs to a person (not an organization),
    3. the last name matches the application,
    4. one of its listed licenses has the same state and number.
    The result is saved with the application. If the registry cannot be
    reached, the result is `error` and the application is still saved.
  - New `.env` key `NPI_REGISTRY_URL` (default: the address above), so
    tests can use a fake registry.
  - Admin Doctors page: shows the NPI, the license and the check result
    (green = match, red = anything else, with the reason). A
    "Check again" button. A link to the NPI Registry page for that NPI,
    and a reminder to check the license on the state board's website.
    Approving a doctor whose check is not `match` asks the admin to
    confirm first.
  - License expiry (server timer):
    - 30 days before: one notification to the doctor and the admins.
    - After it expires: the doctor is hidden from the booking list, and
      new bookings with them are refused, until the doctor enters a new
      expiry date. Visits already booked stay.
  - Doctor profile: the NPI and license number cannot be changed there
    (they define who the doctor is; ask the admin). A new expiry date can
    be entered; it runs the check again and tells the admins.
  - No document uploads (no Supabase storage, see the technology rules).
  - Update regression check step 2 above: apply with an NPI and license.
  - README: the new fields, the check, and the new `.env` key.
- Check:
  - A broken NPI (wrong check digit) is refused at once (422).
  - With a fake registry: a matching NPI gives `match`; a wrong last name
    or license gives `mismatch`; an unknown NPI gives `not-found`;
    a registry that is down gives `error`, and the application is saved.
  - The same NPI cannot be used by a second account.
  - The admin sees the result and can check again.
  - An expired license hides the doctor from booking; a new date brings
    them back.
  - Server tests and browser tests (with a fake registry in `e2e/`).
  - Regression check.
- Spec: B11, item 2.

## Phase 10 — Who sees patient data (added 2026-12-29)

Today any doctor with any booking with a patient sees all of that
patient's data forever: after a hand-off, and even after rejecting the
booking. This phase shows each doctor the data from their own time of
care only (spec B12, item 1).

### T28 — A doctor sees patient data only from their time of care

- Needs: T27
- Do:
  - One shared server rule, with the three kinds of doctor in spec B12,
    item 1: current (sees all), former (sees data up to the end of their
    care), never treated (sees only the scores sent with the booking).
    It replaces `doctorSeesPatient`.
  - "End of care" for a former doctor: when another doctor first approved
    a plan for the patient after this doctor's last visit or plan.
  - Use it in three places:
    1. the progress page (`GET /care/patients/:patientId/progress`):
       a former doctor gets only scores, check-ins, plans and task ticks
       dated up to the end of their care;
    2. the patient's plan on a booking (`GET /care/bookings/:id/plan`):
       a former doctor gets the last plan from their time, not the new one;
    3. the score trend in the doctor's appointment list: cut at the same
       date for a former doctor, none for a doctor who never treated the
       patient.
  - The doctor's own records do not change: their bookings with the
    scores sent at booking, their chats, their reviews.
  - Website: a former doctor's progress page says "Shown up to <date>,
    when the patient moved to another doctor." A refused page shows a
    plain message instead of an error.
  - Update the routes table in `design.md` (done with the spec change).
- Check:
  - Unit tests for each case: latest plan approver; open booking;
    referral not yet confirmed; rejected and never accepted bookings;
    a summary waiting for review; a hand-off before and after the new
    doctor approves a plan; a former doctor who gets a new open booking.
  - A former doctor sees check-ins and task ticks from before the end of
    their care, and none from after it.
  - A browser test: after a referral and the new doctor's approved plan,
    the first doctor's progress page stops at that date, and they still
    see their own past chat and review.
  - Regression check.
- Spec: B12, item 1.

## Phase 11 — HIPAA safeguards in the app (added 2026-12-29)

BAAs cover the data at other companies. The HIPAA Security Rule also asks
for safeguards inside our own app. Two were missing (spec B13).

### T29 — Log who opened patient data

- Needs: T28
- Do:
  - One helper that writes a "viewed" line to the audit log: who (user
    and role), which patient, what kind of data, when. Never the data.
  - Call it when a doctor or admin opens: the progress page, a booking's
    scores, a booking's plan, a chat history, a chat summary.
  - Not for a patient opening their own data.
  - Admin audit page: filter by patient.
- Check:
  - Tests: each of the five views writes one line with the right patient
    and kind; a patient's own view writes none; no line holds patient data.
  - The admin can filter by patient and sees the views.
  - Regression check.
- Spec: B13, item 1.

### T30 — Log out after no activity

- Needs: T29
- Do:
  - Server: a login token works for 30 minutes (today 1 day). A route
    gives an active user a new token.
  - Website: after 15 minutes with no mouse or keyboard use, log out and
    show "You were logged out after 15 minutes without activity."
    While the user is active, get a new token before the old one ends.
  - An open chat counts as activity.
  - New `.env` keys for the two times, with the defaults above.
  - README: the new keys.
- Check:
  - Tests: an old token is refused; an active user gets a new token;
    the website logs out after the idle time (shortened in the test).
  - Regression check.
- Spec: B13, item 2.

## Phase 12 — Public landing page (added 2026-12-29)

A visitor saw only a login form. A public page makes the project look
like a real service (spec B14).

### T31 — Public landing page

- Needs: T30
- Do:
  - `/` shows the landing page to a visitor who is not logged in, and the
    home page to a logged-in user, as today.
  - Sections: top part with two buttons ("Get started" goes to register,
    "Join as a doctor" goes to register then Apply Doctor), how it works
    (4 steps), features, trust and privacy, sample doctors, patient
    reviews, numbers, questions and answers, footer with the 988 crisis
    line.
  - Same Sunshine design as the other pages (`sh-` classes), and it
    works on a phone-sized screen.
  - All made-up content in one file (`landingContent.js`). It shows only
    when `REACT_APP_DEMO_CONTENT=true`.
  - README: the new setting, and what to remove before launch.
- Check:
  - Browser tests: a visitor sees the landing page and both buttons
    work; a logged-in user still sees their home page; without the demo
    setting no made-up content shows, but the 988 line does.
  - Lint. Regression check.
- Spec: B14.

### T32 — Landing page redesign, pricing and app screens

- Needs: T31
- Do:
  - Rebuild the landing page with about six sections that each look
    different: top part, how it works, app tour, pricing, trust and
    privacy, questions. Bigger text, fewer background changes. Doctors
    and reviews become one small strip.
  - App screens: take screenshots of our own pages (plan, progress, chat,
    check-in) from the browser-test app, with made-up test data only.
    Save them as pictures in `Assets/`, with a note on how they were made.
  - Pricing: plans, "insurance accepted", how soon you can see a doctor.
    Demo content, in `landingContent.js`. Without demo content, show only
    true facts.
  - Keep: both main buttons, the 988 line, the demo setting.
  - Works on a phone-sized screen.
- Check:
  - Browser tests updated: both buttons work, the 988 line shows, no
    made-up content without the demo setting, a logged-in user sees home.
  - Screenshots of the demo page at desktop and phone size, checked by eye.
  - Lint. Regression check.
- Spec: B15.

## Phase 13 — The patient picks the referral time (added 2026-12-29)

On a referral, the first doctor picked a time in the new doctor's
calendar without seeing it. The new doctor could reject it, and everyone
started over. Now the patient picks the time when they confirm (spec B16).

### T33 — The patient picks the time of a referral

- Needs: T32
- Do:
  - Server: `POST /care/bookings/:id/referral` takes only `doctorId`.
    The referral is saved as today (`pending`, not confirmed), but with
    no time yet: `startAt` and `endAt` are empty, `date` and `time` are
    empty text.
  - Server: `POST /care/referrals/:bookingId/confirm` now takes `date`
    and `time`. It checks the time is in the future, within a year, and
    free for the new doctor and the patient (the same check as a
    follow-up). Then it saves the time and the confirmation together.
    It also links valid PHQ-9 and GAD-7 answers, like a follow-up.
  - A referral that already has a time (made before this step) can
    still be confirmed without one.
  - The patient's notification no longer names a time. It says to pick
    one in their appointments.
  - Doctor's "Next visit" card: on "Refer to another doctor", hide the
    date and time. Show specialization and doctor only.
  - Patient's appointments: a referral shows "Time not picked yet" and a
    "Pick a time" button. It opens a small window with the new doctor's
    name, specialization and working hours, and a date and time picker.
  - Any list or page that shows a booking's date shows "Not picked yet"
    when there is no time, instead of "Invalid date".
- Check:
  - Server unit tests: a referral without a time is saved; confirm
    without a time fails; confirm with a busy time fails; confirm with a
    free time saves it and tells the new doctor; an old referral with a
    time still confirms.
  - The new doctor does not see the referral until the patient confirms.
  - The follow-up still needs a date and time, as today.
  - Lint. Regression check.
- Spec: Story 9. FR-022. B16.

## Phase 14 — A referral that waits too long (added 2026-12-29)

After T33, a referral waits for the patient to pick a time. If they never
do, it stays `pending` forever. The patient can drop out of care without
anyone noticing. And the first doctor cannot book a follow-up, because a
waiting referral counts as the open next visit (spec B17).

### T34 — Reminders and cancel for a waiting referral

- Needs: T33
- Do:
  - A waiting referral: `pending`, not confirmed, no time yet. Its age
    counts from when the doctor made it (`createdAt`).
  - Patient reminder: from 9:00, one in-app reminder a day, for the first
    7 days. Type `referral-reminder`. Links to their appointments.
    No PHI, no doctor name in the text.
  - Doctor notice: after 3 days, the referring doctor gets one in-app
    notification: the patient has not picked a time yet. Type
    `referral-waiting`. Links to the review page of that visit. Only once.
  - Both run in the existing timers job (`lib/engagement.js` or a new
    `lib/referralTimers.js`), and never send the same thing twice.
  - Cancel: `POST /care/referrals/:bookingId/cancel`, for the doctor who
    made the referral, only while it still waits. The booking is deleted
    (it has no time, chat or answers yet). The patient is told. Audit
    entry `booking.referral_cancel`.
  - "Next visit" card: a waiting referral shows a "Cancel referral"
    button. After it, the doctor can book a follow-up or refer again.
- Check:
  - Server unit tests: one reminder a day, none after 7 days, none for a
    confirmed referral; one doctor notice after 3 days; cancel works only
    for the referring doctor and only while waiting.
  - A confirmed referral cannot be cancelled this way.
  - Lint. Regression check.
- Spec: Story 9. FR-022. B17.

## Phase 15 — Sign in with Google or Microsoft (added 2026-12-31)

Patients can sign in with their Gmail or Outlook account instead of a
password. Our own server does it, not Supabase (spec B18).

### T35 — Plan the sign-in with Google or Microsoft

- Needs: T34
- Do: write the plan into `spec.md` (Story 14, FR-025, B18),
  `design.md` (5.12, 8.7a, 9.1a, screens, settings), this file and
  `CLAUDE.md`. No code.
- Check: the three files agree.
- Spec: Story 14. FR-025. B18.

### T36 — Server: sign in with Google or Microsoft

- Needs: T35
- Do:
  - Database: `User.password` becomes optional. New tables
    `OAuthAccount` and `LoginCode` (design 5.12). One migration.
  - Password login: an account with no password gets the normal
    "wrong password" answer, never a crash.
  - `lib/oauth.js` with `openid-client`: start, callback and exchange
    (design 8.7a). PKCE, `state` and `nonce` in a signed httpOnly cookie.
  - Routes `/auth/oauth/...` (design 9.1a). Audit `user.oauth_login`.
  - A provider with no keys in `.env` is turned off: its start route
    says so, and the server still starts.
  - `.env.example` and README: the new keys, and how to register the app
    in Google Cloud Console and Microsoft Entra.
- Check:
  - Server unit tests, with a fake provider (no real Google or
    Microsoft call): a new email makes a patient; a known email links to
    that account; an unchecked email is refused; the admin is refused;
    a bad `state` is refused; a login code works once, and not after
    60 seconds; a password login to an account with no password fails.
  - Lint. Regression check.
- Spec: Story 14. FR-025. B18.

### T37 — Website: Google and Microsoft buttons

- Needs: T36
- Do:
  - `OAuthButtons` on Login and Register, under the form, in the
    Sunshine style.
  - Route `/oauth/done`: posts the code, saves the token like a password
    login, and goes to the home page.
  - `/login?oauth=failed`: a short, plain message for each reason.
  - A button for a provider that is turned off does not show.
- Check:
  - Screenshots of Login and Register, laptop and phone.
  - A real sign-in with a test Gmail and a test Outlook account (the
    user does this, with their own keys).
  - Lint. Build. Regression check.
- Spec: Story 14. FR-025. B18.

---

## Order at a glance

```
T00 -> T01 -> T02 -> T03 -> T04 -> T05
            -> T06 -> T07 -> T07a -> T08 -> T08a     (done)
            -> T09 -> T10                            Phase 3: chat
            -> T11 -> T12 -> T13 -> T14              Phase 4: AI summary
            -> T15 -> T16                            Phase 5: alerts
            -> T17 -> T18 -> T19 -> T20              Phase 6: between visits
            -> T21 -> T22                            Phase 7: progress and speed
            -> T25 -> T26                            Phase 8: tests and docs
            -> T27                                   Phase 9: real provider checks
            -> T28                                   Phase 10: who sees patient data
            -> T29 -> T30                            Phase 11: HIPAA safeguards
            -> T31 -> T32                            Phase 12: public landing page
            -> T33                                   Phase 13: patient picks the referral time
            -> T34                                   Phase 14: a referral that waits too long
            -> T35 -> T36 -> T37                     Phase 15: sign in with Google or Microsoft
```

We do them one by one, in this order, even where two could run side by side.
