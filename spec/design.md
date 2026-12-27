# Design — AI-assisted mental health care

Status: Approved by the user on 2026-12-26
Date: 2026-12-26. Updated 2026-12-27: MongoDB replaced by PostgreSQL on Supabase.
Also 2026-12-27: no alert at booking, no live notifications; Socket.IO is for
the chat only; timers run inside the server until T23 (spec B10).
Other files: `spec.md` (what and why), `tasks.md` (the steps)

This file says **how** we build what `spec.md` asks for.
It must follow the rules in `spec.md` Part A.

---

## 1. What we start from

The current code, as read on 2026-12-26:

- `server/` — Express 4, Mongoose 8, JWT login. ES modules.
- Three models: `User`, `Doctor`, `Booking`.
- Three route groups: `/api/v1/auth`, `/api/v1/admin`, `/api/v1/doctor`.
- `client/` — Create React App, Ant Design, Redux, axios. JavaScript.
- Notifications are arrays on the user (`unSeenNotifications`, `seenNotifications`).

Problems in the current code that this upgrade must fix:

1. **Admin routes do not check the admin role.** Any logged-in user can call them.
2. **Notification routes need no login.** They trust a `userId` in the body.
3. **A doctor can change any appointment's status**, not only their own.
4. **Booking trusts the client's `doctorInfo`.** The doctor to notify should
   come from the database.
5. **`changeAccountStatus` does not wait for `user.save()`.**
6. **Booking date and time are saved apart.** `time` is today's date plus
   the hour. So we cannot tell exactly when an appointment starts.
   We add one real start time (`startAt`).
7. **Time zones.** Dates are read in the server's time zone.
   We keep that for now, and store `startAt` in UTC.
8. **The database changes.** MongoDB is replaced by PostgreSQL on Supabase,
   in task T02. We start with an empty database. The old answer shapes stay
   the same, so the old client keeps working (section 5.1).

---

## 2. Big picture

Four Node processes. All share PostgreSQL (on Supabase) and RabbitMQ.

```
                 Browser (React)
                  |          |
             HTTP |          | Socket.IO (chat only)
                  v          v
        +-----------------------------+
        |  api  (Express + Socket.IO) |
        +-----------------------------+
           |          |
           v          v
     PostgreSQL    RabbitMQ (cloud)
           ^          |
           |          v
        +-------------------+      +-------------------+
        |  worker           |----->| LLM provider      |
        |  (LLM, email)     |      | (BAA signed only) |
        +-------------------+      +-------------------+
           ^
           |  reads and updates timers in PostgreSQL
        +-------------------+      +-------------------+
        |  scheduler        |      |  scaler           |
        |  (every minute)   |      | (queue length ->  |
        +-------------------+      |  worker count)    |
                                   +-------------------+
```

| Process | Job | How many |
| --- | --- | --- |
| `api` | HTTP routes, Socket.IO, chat | 1 per release color (see section 12) |
| `worker` | Session analysis (LLM), sending email | 1 to 4, set by the scaler |
| `scheduler` | Timers: alerts, chat time-outs, reviews, reminders, check-ins. Runs inside `api` (`lib/timers.js`) until T23 moves it to its own process. | Exactly 1 |
| `scaler` | Watches queue length, changes the worker count | Exactly 1 |

Why separate processes:

- The LLM call is slow. It must not block the API.
- Timers must keep running even when nobody uses the app.
- Only the worker count needs to grow. The API stays small.

---

## 3. Folder layout

New files only. Existing files stay where they are, except the MongoDB
files (`Models/`, `database/db.js`). Task T02 removes those.

```
server/
  config/env.js              read and check .env at start-up
  prisma/
    schema.prisma            all tables (section 5)
    migrations/              table changes, committed with the code
  lib/
    db.js                    one shared Prisma client, with field encryption
    legacyShape.js           old answer shape for old pages (section 5.1)
    scoring.js               PHQ-9 and GAD-7 totals and labels
    risk.js                  safety rules, risk level from a score
    crypto.js                encrypt and decrypt text fields
    redact.js                remove PHI from text
    audit.js                 write audit log entries
    cache.js                 small in-memory cache with time limit
    queue.js                 RabbitMQ connect, publish, consume
    alerts.js                create, send, acknowledge, escalate alerts
    timers.js                every-minute timers (in the server until T23)
    mailer.js                send email through SMTP
  llm/
    client.js                provider call, BAA check
    prompt.js                build the prompt from safe data
    schema.js                JSON shape the LLM must return
  middleware/requireRole.js  role and ownership checks
  controllers/               new controllers per feature
  routes/careRoutes.js       new care routes
  routes/alertRoutes.js      new alert routes
  socket/index.js            Socket.IO login check and chat events (chat only)
  worker/index.js            worker process entry
  worker/jobs/sessionAnalysis.js
  worker/jobs/sendEmail.js
  scheduler/index.js         own timer process, from T23 (before: lib/timers.js)
  scaler/index.js            scaler process entry
  scripts/backfillStartAt.js one-time fix for old bookings
  test/*.test.js             unit tests (node --test)
  ecosystem.config.cjs       PM2 process list

client/src/
  api/care.js                calls for the new routes, same style as api/api.js
  lib/socket.js              one Socket.IO connection
  components/care/           new shared parts, e.g. CrisisBanner.jsx (section 10)
  Pages/                     new pages sit next to the old ones (section 10)

deploy/
  nginx.conf                 routes traffic to the live color
  deploy.js                  blue/green release and rollback

client/cypress/              browser tests (last step)
```

---

## 4. New packages

| Where | Package | Why |
| --- | --- | --- |
| server | `prisma` (dev), `@prisma/client` | Talk to PostgreSQL. Replaces `mongoose` (T02). Any extra driver package is chosen in T02 from the current Prisma docs. |
| server | `socket.io` | Live chat (only the chat) |
| server | `amqplib` | RabbitMQ client |
| server | `openai` | LLM calls |
| server | `zod` | Check the LLM's JSON answer |
| server | `nodemailer` | Email alerts |
| server | `node-cron` | Scheduler timing |
| server | `pm2` | Run and scale processes |
| server (dev) | `autocannon` | Measure speed (p95) |
| client | `socket.io-client` | Live chat (only the chat) |
| client (dev) | `cypress` | Browser tests, last step |

RabbitMQ runs as a normal install on the machine (it needs Erlang first).
A hosted RabbitMQ service also works. No Docker.

---

## 5. Data model (PostgreSQL)

### 5.0 Database, Prisma and Supabase

- The database is PostgreSQL, hosted on Supabase.
- Supabase is only the database. We do not use Supabase login, storage,
  real-time or its automatic REST API.
- The server talks to the database through Prisma.
  - The tables are written in `server/prisma/schema.prisma`.
  - Table changes are Prisma migrations in `server/prisma/migrations/`.
    They are committed with the code.
- `DATABASE_URL` is the Supabase **transaction pooler** (port 6543).
  The running processes use it. It allows many connections at once.
  (Until T10 we used the session pooler, port 5432. It allows only 15
  connections in total, and old connections from stopped processes filled
  it up during testing.)
- `prisma migrate` uses the **session pooler** (port 5432, same host),
  because a migration needs one steady connection. `lib/dbConfig.js`
  builds that address from `DATABASE_URL`, unless `DIRECT_URL` is set.
- Prisma 7 notes (checked in T02):
  - The URL lives in `server/prisma.config.mjs`, not in the schema.
  - The client is generated into `server/generated/` as TypeScript files.
    That is Prisma's own code, which we never edit. Node 24 runs it
    directly, so all our code stays plain JavaScript.
    The folder is not committed. `npm install` makes it again.
  - The client needs the `pg` driver adapter (`@prisma/adapter-pg`).
- The link to the database is always encrypted. If `DATABASE_CA_CERT`
  points to Supabase's certificate, the server also checks the database's
  identity. Production must set it.
- Lock-down (spec rule A3):
  - Turn off the Supabase Data API (its automatic public REST API)
    in the project settings.
  - Turn on Row Level Security (RLS, a per-row access rule) on every table,
    with no policies. So if the Data API is ever turned on by mistake,
    it still returns nothing. Our server connects as the database owner,
    so RLS does not block it.
  - The Supabase `anon` and `service_role` keys are never used anywhere.
- Two Supabase projects: one for development and tests, one for production.
  Tests never touch production.
- IDs are UUIDs. Times are `timestamptz`, stored in UTC.
- Fields marked **enc** are encrypted before saving (section 7.3).
  They are `text` columns that hold `v1:...`.
  Lists are turned into JSON first, then encrypted.
- New columns on old tables are optional, or have a default.

### 5.1 Keeping old pages working

The old client expects MongoDB-style answers. It reads `_id`.
A booking holds a full `doctorInfo` and `userInfo` object.
The user holds two notification arrays.

So the server keeps that shape for the old routes:

- Every record in an answer gets `_id`, with the same value as `id`.
- Booking answers include `doctorInfo` and `userInfo` objects, as before.
- The user answer still has `unSeenNotifications` and `seenNotifications`.
  They are built from the `Notification` table.
- `lib/legacyShape.js` does this in one place.

New routes and new screens use the normal `id`.

### 5.2 Current tables (moved from MongoDB in T02)

We start with an empty database. No old data is copied.

**User**

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| name | text | |
| email | text, unique | |
| password | text | bcrypt hash |
| isDoctor | boolean, default false | |
| isAdmin | boolean, default false | |
| createdAt, updatedAt | timestamptz | |

**Doctor**

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| userId | uuid → User, unique | One doctor record per user |
| firstName, lastName | text | |
| phoneNumber | text | Was a number. Text keeps leading zeros. |
| website, address, department, specialization, experience | text | |
| feePerConsultation | integer | |
| timings | text[] | For example `["09:00", "17:00"]` |
| status | text, default `pending` | `pending` / `approved` / `rejected` |
| createdAt, updatedAt | timestamptz | |

Index: `status`.

**Booking**

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| userId | uuid → User | The patient |
| doctorId | uuid → Doctor | |
| date | text | Same format as today |
| time | text | Same format as today |
| status | text, default `pending` | |
| createdAt, updatedAt | timestamptz | |

MongoDB kept the doctor twice (`doctorId` and `doctorInfo`), and the patient
twice (`userId` and `userInfo`). Here each is one foreign key.
`doctorInfo` and `userInfo` are built from them (section 5.1).

Indexes: `(doctorId, date, time)` for the availability check, and `userId`.

**Notification** (new table, replaces the two arrays on the user)

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| userId | uuid → User | Who gets it |
| type | text | Same values as today |
| message | text | |
| data | jsonb | Optional extra data, as today |
| onClickPath | text | |
| seen | boolean, default false | |
| createdAt | timestamptz | |

Index: `(userId, seen)`.

### 5.3 Booking: new columns

Added in later tasks. All optional.

| Column | Type | Note |
| --- | --- | --- |
| status | text | Adds `completed`, `missed` |
| assessmentId | uuid → Assessment | The assessment used for this booking |
| startAt | timestamptz | Real start time, built from `date` + `time` |
| endAt | timestamptz | `startAt` + 60 minutes |
| chatStartedAt | timestamptz | First message time |
| chatEndedAt | timestamptz | |
| chatEndedBy | text | `doctor` / `timeout` |
| followUpOfId | uuid → Booking | Set when the doctor books a follow-up |
| referredFromId | uuid → Booking | Set on a referral |
| referralConfirmed | boolean | Patient confirmed the referral |

Index: `(status, endAt)`, for chat time-outs.

### 5.4 Assessment (new)

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| patientId | uuid → User | |
| phq9Answers | **enc** | 9 numbers |
| gad7Answers | **enc** | 7 numbers |
| phq9Total, gad7Total | integer | Plain, so trends can be queried |
| phq9Label, gad7Label | text | From `lib/scoring.js` |
| selfHarm | integer | Question 9 answer |
| highRisk | boolean | From `lib/risk.js` |
| validUntil | timestamptz | `createdAt` + 14 days |
| createdAt | timestamptz | |

Index: `(patientId, createdAt)`.

### 5.5 ChatMessage (new)

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| bookingId | uuid → Booking | |
| senderId | uuid → User | |
| senderRole | text | `patient` / `doctor` |
| text | **enc** | |
| sentAt | timestamptz | |

Index: `(bookingId, sentAt)`.

### 5.6 SessionAnalysis (new)

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| bookingId | uuid → Booking, unique | One per appointment |
| patientId | uuid → User | |
| doctorId | uuid → Doctor | |
| status | text | `queued` / `processing` / `ready` / `failed` / `reviewed` |
| attempts | integer, default 0 | |
| summary | **enc** | LLM draft |
| riskScore | integer 0–100 | LLM |
| riskReasons | **enc** | LLM |
| riskLevel | text | `low` / `medium` / `high`. Set by the server from the score |
| thresholdUsed | integer | Threshold at the time of analysis |
| planDraft | **enc** | Five parts (section 5.7) |
| medicationFlag | boolean | Medication words found in the draft |
| reviewDueAt | timestamptz | Chat end + 24 hours |
| reviewSummary | **enc** | Doctor's final text |
| riskMark | text | `right` / `wrong` |
| reviewedAt | timestamptz | |
| overdueAlertSent | boolean, default false | |
| createdAt, updatedAt | timestamptz | |

Index: `(doctorId, status)`, and `(status, reviewDueAt)`.

### 5.7 TreatmentPlan and PlanTask (new)

One `TreatmentPlan` row per version. The newest approved one is the current plan.

**TreatmentPlan**

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| patientId | uuid → User | |
| doctorId | uuid → Doctor | |
| version | integer | 1, 2, 3… |
| analysisId | uuid → SessionAnalysis | Empty if written by hand |
| goals | **enc** | List of text |
| careSteps | **enc** | Doctor care steps |
| nextAppointmentDate | timestamptz | Set by the doctor |
| warningSigns | **enc** | List of text |
| status | text | `approved` / `replaced`. Only approved plans are saved |
| approvedAt | timestamptz | |

Unique: `(patientId, version)`.

**PlanTask**

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| planId | uuid → TreatmentPlan | |
| text | **enc** | |
| sortOrder | integer | |
| doneDates | date[] | Days the patient ticked it |

### 5.8 CheckIn (new)

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| patientId | uuid → User | |
| weekStart | date | Monday of that week |
| mood | integer 1–5 | |
| selfHarm | integer 0–3 | |
| note | **enc** | Optional |
| highRisk | boolean | From `lib/risk.js` |
| createdAt | timestamptz | |

Unique: `(patientId, weekStart)`.

### 5.9 Alert and AlertSend (new)

**Alert**

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| type | text | `high-risk` / `review-overdue` / `disengaged` / `analysis-failed` |
| source | text | `booking` / `session` / `checkin` / `system` |
| patientId | uuid → User | |
| doctorId | uuid → Doctor | |
| refId | uuid | The assessment, analysis or check-in |
| status | text | `open` / `acknowledged` |
| stage | text | `doctor` / `doctor-resent` / `admin` |
| nextActionAt | timestamptz | When the scheduler looks at it next |
| acknowledgedById | uuid → User | |
| acknowledgedAt | timestamptz | |
| createdAt | timestamptz | |

Index: `(status, nextActionAt)`.

**AlertSend** (one row per send)

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| alertId | uuid → Alert | |
| toUserId | uuid → User | |
| channels | text[] | `inapp`, `email` |
| sentAt | timestamptz | |

### 5.10 AuditLog (new)

Insert only. A database trigger blocks every `UPDATE` and `DELETE` on this
table. So not even a bug in our code can change the log.

| Column | Type | Note |
| --- | --- | --- |
| id | uuid | |
| at | timestamptz | |
| actorId | uuid | Empty for `system` |
| actorRole | text | `patient` / `doctor` / `admin` / `system` |
| action | text | e.g. `llm.session_analysis`, `alert.acknowledge`, `settings.threshold`, `plan.approve` |
| targetType, targetId | text, uuid | What it was about |
| provider, model | text | For LLM calls |
| redactions | integer | How many PHI items were removed |
| outcome | text | `ok` / `error` |
| durationMs | integer | |

Index: `at`.
No PHI. No prompt text. No LLM answer text.

### 5.11 Settings (new)

One row only (`id = 1`, kept by a check rule).

| Column | Type | Default |
| --- | --- | --- |
| riskThreshold | integer | 70 |
| mediumFrom | integer | 40 |
| updatedAt | timestamptz | |

---

## 6. Status of an appointment

```mermaid
stateDiagram-v2
  [*] --> pending: patient books (with assessment)
  pending --> approved: doctor accepts
  pending --> rejected: doctor rejects
  approved --> completed: doctor clicks Finish, or time runs out after messages
  approved --> missed: time runs out, no messages
  completed --> [*]
  missed --> [*]
  rejected --> [*]
```

- A follow-up booked by the doctor starts at `approved`.
- A referral starts at `pending`, and waits for the patient to confirm.

---

## 7. Safety and privacy design

### 7.1 Roles (`middleware/requireRole.js`)

- `authMiddleware` stays as it is. It also sets `req.userId`.
- `requireRole('admin' | 'doctor' | 'patient')` loads the user and checks
  `isAdmin` and `isDoctor`. It puts the user on `req.user`.
- Ownership checks live in each controller.
  A doctor only reads bookings where `doctorId` is their doctor record.
  A patient only reads their own records.
- The two notification routes start to need a login.
  The client sends the token in the same step, so nothing breaks.

### 7.2 Scoring and risk (`lib/scoring.js`, `lib/risk.js`)

Pure functions with no database. Easy to test.

```js
scorePhq9(answers)  // -> { total, label }   throws on bad input
scoreGad7(answers)  // -> { total, label }
assessmentRisk({ phq9Total, gad7Total, selfHarm })   // -> { highRisk, reasons }
checkInRisk({ mood, selfHarm })                       // -> { highRisk, reasons }
riskLevel(score, { riskThreshold, mediumFrom })       // -> 'low' | 'medium' | 'high'
```

The question 9 rule is a constant in the code. It is not in Settings.

### 7.3 Encryption (`lib/crypto.js`)

- AES-256-GCM (a standard, strong cipher) from Node's built-in `crypto`.
- The key comes from `DATA_ENCRYPTION_KEY` in `.env` (32 bytes, base64).
- Saved form: `v1:<iv>:<tag>:<data>`. The `v1` lets us change keys later.
- A Prisma client extension in `lib/db.js` encrypts on save and decrypts
  on read, for the fields marked **enc**.
- Supabase also encrypts its disks. Our field encryption is a second layer,
  so a leaked database copy still hides the sensitive text.
- Totals and dates stay plain, so we can sort and chart them.

### 7.4 PHI removal (`lib/redact.js`)

Two passes before any LLM call:

1. **Known values.** We know the patient's and doctor's names, emails,
   phone numbers, address and website. We replace each with a tag
   such as `[PATIENT]`, `[DOCTOR]`, `[EMAIL]`.
2. **Patterns.** Regular expressions catch other emails, phone numbers,
   web links, long ID numbers and street addresses.

The function returns the clean text and a count. The count goes into the
audit log. A test file holds sample chats with fake PHI. The test fails if
any PHI gets through (success measure SC-005).

### 7.5 BAA check (`llm/client.js`)

- The provider is **OpenRouter** (user decision, 2026-12-27). `.env` has
  `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_BASE_URL`, and
  optional `LLM_BAA_SIGNED` and `LLM_ZDR` (`llm/config.js`).
- OpenRouter has **not** signed a HIPAA agreement (BAA). So the worker sends
  data only when `NODE_ENV=development` (fake data only, with a warning), or
  when `LLM_BAA_SIGNED=true` (only with a real signed agreement).
  Otherwise the job is marked `failed` at once and the doctor writes the
  summary and plan by hand.
- Every request asks OpenRouter for providers that keep no data
  (`provider: { data_collection: "deny", zdr: true }`).
- We ask for our JSON shape (`response_format`), but do not *require* it:
  in the T13 test, the private providers for the model did not support it,
  so requiring it left no provider. `llm/schema.js` (zod) checks every
  answer; a wrong shape counts as a failed try.

### 7.6 Audit log (`lib/audit.js`)

- `audit.write({ actorId, actorRole, action, ... })`.
- Called for: every LLM call, every alert acknowledgement,
  every threshold change, every plan approval.
- A database trigger stops any change or delete on the table (section 5.10).

### 7.7 Emails

- One template per alert type. No names, no scores, no text from the chat.
- Example: "You have a new high-risk alert in Sunshine Health. Please log in."

---

## 8. Main flows

### 8.1 Booking with assessment

```
Patient                api                         PostgreSQL
  | GET /care/assessments/current                    |
  |------------------->| find newest, validUntil > now
  |<-- none or valid --|
  | (fills form if none)
  | POST /care/assessments {phq9[9], gad7[7]}        |
  |------------------->| score + risk in code ------>| save Assessment
  |<-- totals, labels, highRisk -- (show 988 if highRisk)
  | POST /auth/book-appointment {..., assessmentId}  |
  |------------------->| check assessment is theirs and valid
  |                    | build startAt/endAt, save Booking (pending)
  |                    | notify doctor (in-app)
  |<-- ok -------------|
```

The booking still runs the old availability check first.
There is no alert at booking (spec B10). High risk shows the patient the
crisis line, and the doctor a red "High risk" tag in their list (T08).

### 8.2 Chat (`socket/index.js`)

1. The client connects with the login token in `auth.token`.
   The server checks it. A bad token is refused.
2. The connection is used only for the chat. Notifications are not live.
3. `chat:join { bookingId }` — the server checks:
   the user is the patient or the doctor of this booking,
   the status is `approved`, and now is between `startAt` and `endAt`.
4. The server tracks who is present. It sends `chat:presence`.
5. `chat:message { bookingId, text }` — only works when both are present.
   The message is encrypted, saved, and sent to the room.
6. `chat:finish` — doctor only. It ends the chat (section 8.3).

### 8.3 Ending the chat

Two ways in, one shared function `endChat(bookingId, endedBy)`:

- The doctor sends `chat:finish`.
- The scheduler finds `approved` bookings where `endAt` has passed.

`endChat` does this:

1. If no message was ever sent: status `missed`. Stop.
2. Status `completed`. Save `chat.endedAt` and `chat.endedBy`.
3. Create `SessionAnalysis` with status `queued` and `reviewDueAt` = now + 24h.
4. Publish a job to the `analysis.session` queue.
5. Send `chat:ended` to the room.

The update uses a condition (`status: 'approved'`), so it only runs once,
even if both ways happen together.

### 8.4 Session analysis (`worker/jobs/sessionAnalysis.js`)

1. Load the analysis. If it is not `queued`, stop (the job already ran).
2. Set it to `processing`.
3. Collect: assessment totals and labels, chat messages, current plan,
   doctor specialization.
4. Remove PHI (section 7.4).
5. Check the BAA flag (section 7.5).
6. Call the LLM. Ask for JSON that matches `llm/schema.js`.
7. Check the answer with `zod`. A bad answer counts as a failure.
8. Look for medication words. If found, set `medicationFlag`.
9. Turn the risk score into a level with the current threshold.
10. Encrypt and save. Status `ready`.
11. Write the audit log entry.
12. Tell the doctor "A chat summary is ready to review" (in-app notification).
13. If the level is `high`: create an alert with `source: session` (from T15).
    It uses an in-app notification and an email.

On failure: retry up to 3 times, 30 seconds apart.
After the third failure: status `failed`, audit entry, and the doctor is told
to write the summary and plan by hand.

The LLM's JSON shape:

```json
{
  "summary": "string, at most 150 words",
  "riskScore": 0,
  "riskReasons": ["string"],
  "plan": {
    "goals": ["string"],
    "patientTasks": ["string"],
    "careSteps": ["string"],
    "nextAppointmentInDays": 14,
    "warningSigns": ["string"]
  }
}
```

The prompt says clearly: no medication, no diagnosis, plain words,
and "on a later visit, change the current plan, do not start again".

### 8.5 Doctor review

1. The doctor opens the review screen from the notification or their list.
2. They see the draft summary, the risk level with reasons, and the draft plan.
   A warning shows if `medicationFlag` is set.
3. If the analysis `failed`, the same screen opens with empty fields.
4. The doctor edits if needed, picks "risk right" or "risk wrong",
   and sets the next appointment date.
5. On approve:
   - A new `TreatmentPlan` version is saved as `approved`.
     The old one becomes `replaced`.
   - The analysis becomes `reviewed`.
   - Any open `high-risk` alert from this analysis is acknowledged.
   - The patient is told "your plan is ready".
   - Audit entry `plan.approve`.
6. From the same screen the doctor can book a follow-up or make a referral.

### 8.6 Alerts (`lib/alerts.js`)

```
create(alert)
  1. save Alert (status open, stage doctor, nextActionAt = now + 15 min)
  2. send to doctor:
       in-app notification
       email job on the email.send queue
  3. record the send in alert.sends

acknowledge(alertId, user)
  only the alert's doctor, or an admin
  set status acknowledged, who, when; audit entry

timers (lib/timers.js), every minute: find open alerts with nextActionAt <= now
  stage doctor        -> resend to doctor; stage doctor-resent; nextActionAt = created + 30 min
  stage doctor-resent -> send to every admin (in-app + email); stage admin;
                         nextActionAt = now + 15 min
  stage admin         -> resend to admins every 15 min until acknowledged
```

The scheduler updates each alert with a condition on the old `stage`.
So one alert cannot be sent twice in the same minute.
All timers are in PostgreSQL, so a restart loses nothing.

### 8.7 Timer jobs (`lib/timers.js`, later the `scheduler` process)

| Job | Runs | What it does |
| --- | --- | --- |
| `alertTimers` | every minute | Section 8.6 |
| `chatTimeouts` | every minute | `endChat` for bookings past `endAt` |
| `reviewDeadlines` | every 10 minutes | Analyses past `reviewDueAt` and not reviewed → `review-overdue` alert to admin |
| `taskReminders` | daily, 09:00 | One notification to each patient with open tasks |
| `checkInPrompts` | Monday, 09:00 | Ask patients with a current plan for their weekly check-in |
| `disengagement` | Monday, 10:00 | Two missed weeks in a row → `disengaged` alert to the doctor |

### 8.8 No live events (spec B10)

Notifications and alerts are saved in the database and show when a page
loads, as notifications always have. Emails go through the `email.send`
queue. So the worker and timers never need to reach a browser directly.

### 8.9 Queues (`lib/queue.js`)

| Queue | Used for | Retry |
| --- | --- | --- |
| `analysis.session` | Session analysis jobs | 3 tries, 30 s apart, then failed |
| `email.send` | Emails | 5 tries, 60 s apart, then logged as failed |

Retries use a "wait" queue with a time limit that sends the job back
when the time is up (RabbitMQ dead-letter queues). All queues are durable,
so jobs survive a restart.

---

## 9. API

All under `/api/v1`. All need a login unless marked.
Old routes keep their paths and answers.

### 9.1 Changed routes

| Route | Change |
| --- | --- |
| `GET/POST /admin/*` | Admin only |
| `POST /auth/mark-all-notifications-as-seen` | Needs login. Uses the token's user |
| `POST /auth/delete-all-seen-notifications` | Needs login. Uses the token's user |
| `POST /auth/book-appointment` | Needs `assessmentId`. Loads the doctor from the database. Sets `startAt`, `endAt` |
| `POST /doctor/updateAppointmentStatus` | Doctor only, own bookings only |
| `GET /doctor/doctor-appointments` | Each booking also carries `assessment`: the check-in summary (totals, labels, self-harm answer, risk flag), or null. Never the raw answers. Saves one call per row (T08). |
| `GET /health` (new, no login) | Says if the database and RabbitMQ are reachable |

### 9.2 New care routes (`/care`)

| Method and path | Who | What |
| --- | --- | --- |
| `GET /care/assessments/current` | patient | Valid assessment or `null` |
| `POST /care/assessments` | patient | Save and score |
| `GET /care/bookings/:id/assessment` | doctor (own) | Scores for one booking |
| `GET /care/chat/:bookingId/messages` | patient or doctor of it | Chat history |
| `GET /care/analyses` | doctor | Their analyses waiting for review |
| `GET /care/analyses/:id` | doctor (own) | One draft |
| `POST /care/analyses/:id/review` | doctor (own) | Approve with edits and risk mark |
| `GET /care/plan` | patient | Current approved plan |
| `POST /care/plan/tasks/:taskId/done` | patient | Tick a task for today |
| `POST /care/checkins` | patient | Weekly check-in |
| `GET /care/patients/:patientId/progress` | doctor who has a booking with them | Trends, moods, tasks |
| `POST /care/bookings/:id/follow-up` | doctor (own) | Book the next visit |
| `POST /care/bookings/:id/referral` | doctor (own) | Refer to another doctor |
| `POST /care/referrals/:bookingId/confirm` | patient | Confirm a referral |

### 9.3 Alert routes (`/alerts`)

| Method and path | Who | What |
| --- | --- | --- |
| `GET /alerts` | doctor, admin | Open alerts for me |
| `POST /alerts/:id/acknowledge` | the alert's doctor, admin | Acknowledge |

### 9.4 Admin safety routes (`/admin/safety`)

| Method and path | What |
| --- | --- |
| `GET /admin/safety/stats` | Right / wrong counts per risk level |
| `GET /admin/safety/settings` | Current threshold |
| `PUT /admin/safety/settings` | Change threshold (audit entry) |
| `GET /admin/safety/audit` | Audit log, newest first, paged |
| `GET /admin/safety/overdue` | Reviews past 24 hours |
| `GET /admin/safety/alerts` | All open alerts |

### 9.5 Socket.IO events

| Direction | Event | Data |
| --- | --- | --- |
| client → server | `chat:join` | `{ bookingId }` |
| client → server | `chat:message` | `{ bookingId, text }` |
| client → server | `chat:finish` | `{ bookingId }` (doctor) |
| server → client | `chat:presence` | `{ patient: bool, doctor: bool }` |
| server → client | `chat:message` | `{ senderRole, text, sentAt }` |
| server → client | `chat:ended` | `{ status }` |

---

## 10. Client screens

New screens are JavaScript (`.jsx`), in the same style as the old pages:
React function components, Ant Design, Redux and axios.
New pages go in `client/src/Pages/`. Shared parts go in
`client/src/components/care/`. Old pages import them where needed.

| Screen | Who | Where it shows |
| --- | --- | --- |
| `AssessmentForm` | patient | Inside the old `BookingPage`, before "Book Now" |
| `CrisisBanner` | patient | After a high-risk assessment or check-in |
| `AssessmentBadge` | doctor | Inside the old `DoctorAppointments` table |
| `AlertList` | doctor, admin | New route `/alerts`, with a menu item |
| `ChatRoom` | patient, doctor | New route `/chat/:bookingId`, linked from both appointment lists |
| `ReviewPage` | doctor | New route `/doctor/reviews/:analysisId` |
| `ReviewList` | doctor | New route `/doctor/reviews` |
| `MyPlan` | patient | New route `/my-plan` |
| `CheckInForm` | patient | Inside `MyPlan` |
| `PatientProgress` | doctor | New route `/doctor/patients/:patientId` |
| `SafetyDashboard` | admin | New route `/admin/safety` |

New menu items go into the existing menus in `Layout.jsx`.
Chat connection: `client/src/lib/socket.js` opens a Socket.IO connection
only on the chat page. Notifications are not live: they show when a page
loads, as before.

Charts in `PatientProgress` use simple SVG lines. No chart library.

---

## 11. Speed: indexes and cache

1. Measure first. `autocannon` runs against the busiest read routes:
   `getAllApprovedDoctors`, `getDoctorById`, `user-appointments`,
   `doctor-appointments`. We write down the p95 time.
2. Check the indexes. Section 5 already lists them, so most exist.
   Run PostgreSQL's `EXPLAIN ANALYZE` (it shows how a query runs)
   on the slow queries. Add an index only where the plan needs one.
3. Cache in memory (`lib/cache.js`) for 60 seconds:
   approved doctors list, and doctor by id.
   Cleared when a doctor profile or status changes.
4. Measure again. Write both numbers in `README.md`.
   We do not promise a number before we measure.

---

## 12. Running in production (no Docker, nothing on AWS run by us)

The database is Supabase (section 5.0). Everything else runs on our own
server: the Node processes with PM2, RabbitMQ and nginx.

**Put the server in the same region as the Supabase project.** Every query
travels to the database and back. From far away that costs about 0.32 s per
query (measured in T07a), so a request with 7 queries takes over 2 s.
In the same region it costs a few milliseconds. The development project is
in US East, so the production server should be in US East too (not on AWS:
for example a VPS in a US East data centre), unless the production Supabase
project is made in another region.

### 12.1 Processes with PM2

`server/ecosystem.config.cjs` lists: `api-blue` (port 8081),
`api-green` (port 8082), `worker`, `scheduler`, `scaler`.
PM2 restarts any process that crashes.

### 12.2 Settings

All settings live in `server/.env`. It is never committed.
`server/.env.example` lists every key with a fake value.

```
PORT, DATABASE_URL, DIRECT_URL (optional), DATABASE_CA_CERT, JWT_SECRET, DEV_MODE, FRONTEND_URL
ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD   (first admin, used by npm run db:setup)
RABBITMQ_URL
DATA_ENCRYPTION_KEY
LLM_PROVIDER, LLM_MODEL, LLM_API_KEY, LLM_BAA_SIGNED
SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
APPOINTMENT_MINUTES=60
WORKER_MIN=1, WORKER_MAX=4, JOBS_PER_WORKER=5
```

`config/env.js` checks the keys each process needs.
A missing key stops the process with a clear message.

### 12.3 Worker scaling by queue length

The `scaler` checks the `analysis.session` queue every 30 seconds.

```
wanted = ceil(waiting jobs / JOBS_PER_WORKER), kept between WORKER_MIN and WORKER_MAX
```

If `wanted` changes, it calls PM2 to set the worker count.
It waits 2 minutes between changes, so the count does not jump around.
Why queue length and not CPU: the worker mostly waits for the LLM,
so its CPU stays low even when it is busy.

### 12.4 Blue/green release with rollback

nginx sits in front. It sends traffic to one color: blue or green.

`deploy/deploy.js` does this:

1. Find the idle color.
2. Put the new release in that color's folder. Run `npm ci`.
3. Run `npx prisma migrate deploy` to apply new table changes.
4. Start or reload that color's `api` in PM2.
5. Call its `/health` until it is fine. Give up after 60 seconds.
6. Point nginx at the new color and reload nginx.
7. Reload `worker`, `scheduler` and `scaler` from the new folder.
   Queued jobs wait in RabbitMQ, so none are lost.
8. Watch `/health` for 5 minutes.
9. If it fails: point nginx back to the old color, reload the old
   worker and scheduler, and print what went wrong.

The old color stays running until the next release, so rollback is instant.

Blue and green share one database. So a migration must work with both the
old and the new code. We add new columns first. We remove old columns only
in a later release, when no running code uses them.
nginx passes the WebSocket upgrade headers, so Socket.IO works.
Open chats reconnect by themselves after a switch.

---

## 13. Testing

| Kind | Tool | What |
| --- | --- | --- |
| Unit | `node --test` | scoring, risk, crypto, redact, alert timers, scaler math |
| API check | manual `curl` or a REST client, listed in each task | Routes and role checks |
| Regression | manual list from `spec.md` rule A1 | After every step |
| Speed | `autocannon` | Before and after section 11 |
| Browser | Cypress (last) | Booking, alert, chat, review, plan |

Unit tests never call the real LLM or send real email.
The LLM client can be swapped for a fake in tests.
Unit tests need no database. API and regression checks use the
development Supabase project, never production.

---

## 14. Risks

| Risk | What we do |
| --- | --- |
| The LLM returns bad JSON | Check with `zod`. Retry. Then manual path. |
| PHI slips through | Two-pass removal, test set, audit count. |
| An alert is lost | Saved first. Timers in PostgreSQL. Admin backup. |
| Supabase's public API exposes our tables | Data API off. RLS on every table with no policies. Keys never used. |
| Supabase BAA | Supabase signs a HIPAA BAA only on a paid plan with its HIPAA add-on. Needed before real patient data. Not needed for development. |
| Supabase runs on AWS | Accepted by the user on 2026-12-27. We manage nothing on AWS ourselves. |
| Too many database connections | The app uses the transaction pooler (port 6543), which allows many connections. Each process keeps a small pool (at most 5). Migrations use the session pooler (limit 15). |
| Encryption key lost | Old data cannot be read. Keep a backup of the key outside the server. |
| Time zone mistakes | Store UTC. Show local time in the browser. A full fix is out of scope. |
| Two timer runs at once (e.g. blue and green servers) | Until T23 the timers run inside the server. Updates use conditions, so double runs do no harm. T23 moves them to one `scheduler` process. |
