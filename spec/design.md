# Design — AI-assisted mental health care

Status: Approved by the user on 2026-12-26
Date: 2026-12-26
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

---

## 2. Big picture

Four Node processes. All share MongoDB and RabbitMQ.

```
                 Browser (React)
                  |          |
             HTTP |          | Socket.IO (live)
                  v          v
        +-----------------------------+
        |  api  (Express + Socket.IO) |
        +-----------------------------+
           |          |          ^
           v          v          | live events
       MongoDB     RabbitMQ -----+
           ^          |
           |          v
        +-------------------+      +-------------------+
        |  worker           |----->| LLM provider      |
        |  (LLM, email)     |      | (BAA signed only) |
        +-------------------+      +-------------------+
           ^
           |  reads and updates timers in MongoDB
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
| `scheduler` | Timers: alerts, chat time-outs, reviews, reminders, check-ins | Exactly 1 |
| `scaler` | Watches queue length, changes the worker count | Exactly 1 |

Why separate processes:

- The LLM call is slow. It must not block the API.
- Timers must keep running even when nobody uses the app.
- Only the worker count needs to grow. The API stays small.

---

## 3. Folder layout

New files only. Existing files stay where they are.

```
server/
  config/env.js              read and check .env at start-up
  lib/
    scoring.js               PHQ-9 and GAD-7 totals and labels
    risk.js                  safety rules, risk level from a score
    crypto.js                encrypt and decrypt text fields
    redact.js                remove PHI from text
    audit.js                 write audit log entries
    cache.js                 small in-memory cache with time limit
    queue.js                 RabbitMQ connect, publish, consume
    realtime.js              send live events to users
    notify.js                in-app notification + live event in one call
    alerts.js                create, send, acknowledge, escalate alerts
    mailer.js                send email through SMTP
  llm/
    client.js                provider call, BAA check
    prompt.js                build the prompt from safe data
    schema.js                JSON shape the LLM must return
  middleware/requireRole.js  role and ownership checks
  Models/                    new models (section 5)
  controllers/               new controllers per feature
  routes/careRoutes.js       new care routes
  routes/alertRoutes.js      new alert routes
  socket/index.js            Socket.IO login check and chat events
  worker/index.js            worker process entry
  worker/jobs/sessionAnalysis.js
  worker/jobs/sendEmail.js
  scheduler/index.js         scheduler process entry
  scheduler/tasks/*.js       one file per timer job
  scaler/index.js            scaler process entry
  scripts/backfillStartAt.js one-time fix for old bookings
  test/*.test.js             unit tests (node --test)
  ecosystem.config.cjs       PM2 process list

client/src/
  ts/
    api/http.ts              axios with the login token
    api/care.ts              typed calls for new routes
    lib/socket.ts            one Socket.IO connection
    types.ts                 shared types
    components/              new TypeScript screens (section 9)
client/tsconfig.json

deploy/
  nginx.conf                 routes traffic to the live color
  deploy.js                  blue/green release and rollback

client/cypress/              browser tests (last step)
```

---

## 4. New packages

| Where | Package | Why |
| --- | --- | --- |
| server | `socket.io` | Live chat and alerts |
| server | `amqplib` | RabbitMQ client |
| server | `openai` | LLM calls |
| server | `zod` | Check the LLM's JSON answer |
| server | `nodemailer` | Email alerts |
| server | `node-cron` | Scheduler timing |
| server | `pm2` | Run and scale processes |
| server (dev) | `autocannon` | Measure speed (p95) |
| client | `typescript`, `@types/react`, `@types/react-dom`, `@types/node` | TypeScript screens |
| client | `socket.io-client` | Live chat and alerts |
| client (dev) | `cypress` | Browser tests, last step |

RabbitMQ runs as a normal install on the machine (it needs Erlang first).
A hosted RabbitMQ service also works. No Docker.

---

## 5. Data model

All new fields on old models are optional. Old records still load.
Fields marked **enc** are encrypted before saving (section 7.3).

### 5.1 Booking (changed)

| Field | Type | Note |
| --- | --- | --- |
| status | String | Adds `completed`, `missed`. Old values stay. |
| assessmentId | ObjectId → Assessment | The assessment used for this booking |
| startAt | Date (UTC) | Real start time. Built from `date` + `time` |
| endAt | Date (UTC) | `startAt` + 60 minutes |
| chat.startedAt | Date | First message time |
| chat.endedAt | Date | |
| chat.endedBy | `doctor` / `timeout` | |
| followUpOf | ObjectId → Booking | Set when the doctor books a follow-up |
| referredFrom | ObjectId → Booking | Set on a referral |
| referralConfirmed | Boolean | Patient confirmed the referral |

### 5.2 Assessment (new)

| Field | Type | Note |
| --- | --- | --- |
| patientId | ObjectId → User | |
| phq9Answers | **enc** | 9 numbers |
| gad7Answers | **enc** | 7 numbers |
| phq9Total, gad7Total | Number | Plain, so trends can be queried |
| phq9Label, gad7Label | String | From `lib/scoring.js` |
| selfHarm | Number | Question 9 answer |
| highRisk | Boolean | From `lib/risk.js` |
| validUntil | Date | `createdAt` + 14 days |

Index: `{ patientId: 1, createdAt: -1 }`.

### 5.3 ChatMessage (new)

| Field | Type | Note |
| --- | --- | --- |
| bookingId | ObjectId → Booking | |
| senderId | ObjectId → User | |
| senderRole | `patient` / `doctor` | |
| text | **enc** | |
| sentAt | Date | |

Index: `{ bookingId: 1, sentAt: 1 }`.

### 5.4 SessionAnalysis (new)

| Field | Type | Note |
| --- | --- | --- |
| bookingId | ObjectId → Booking | Unique. One per appointment |
| patientId, doctorId | ObjectId | |
| status | `queued` / `processing` / `ready` / `failed` / `reviewed` | |
| attempts | Number | |
| summary | **enc** | LLM draft |
| riskScore | Number 0–100 | LLM |
| riskReasons | **enc** | LLM |
| riskLevel | `low` / `medium` / `high` | Set by the server from the score |
| thresholdUsed | Number | Threshold at the time of analysis |
| planDraft | **enc** | Five parts (section 5.5) |
| medicationFlag | Boolean | Medication words found in the draft |
| reviewDueAt | Date | Chat end + 24 hours |
| review.summary | **enc** | Doctor's final text |
| review.riskMark | `right` / `wrong` | |
| review.reviewedAt | Date | |
| overdueAlertSent | Boolean | |

### 5.5 TreatmentPlan (new)

One document per version. The newest approved one is the current plan.

| Field | Type | Note |
| --- | --- | --- |
| patientId, doctorId | ObjectId | |
| version | Number | 1, 2, 3… |
| analysisId | ObjectId → SessionAnalysis | |
| goals | **enc** | List of text |
| tasks | Array | `{ taskId, text (enc), doneDates: [Date] }` |
| careSteps | **enc** | Doctor care steps |
| nextAppointmentDate | Date | Set by the doctor |
| warningSigns | **enc** | List of text |
| status | `approved` / `replaced` | Only approved plans are saved here |
| approvedAt | Date | |

Index: `{ patientId: 1, status: 1, version: -1 }`.

### 5.6 CheckIn (new)

| Field | Type | Note |
| --- | --- | --- |
| patientId | ObjectId | |
| weekStart | Date | Monday of that week |
| mood | Number 1–5 | |
| selfHarm | Number 0–3 | |
| note | **enc** | Optional |
| highRisk | Boolean | From `lib/risk.js` |

Unique index: `{ patientId: 1, weekStart: 1 }`.

### 5.7 Alert (new)

| Field | Type | Note |
| --- | --- | --- |
| type | `high-risk` / `review-overdue` / `disengaged` / `analysis-failed` | |
| source | `booking` / `session` / `checkin` / `system` | |
| patientId, doctorId | ObjectId | |
| refId | ObjectId | The assessment, analysis or check-in |
| status | `open` / `acknowledged` | |
| sends | Array | `{ at, channels: ['live','inapp','email'], to: userId }` |
| nextActionAt | Date | When the scheduler looks at it next |
| stage | `doctor` / `doctor-resent` / `admin` | |
| acknowledgedBy, acknowledgedAt | | |

Index: `{ status: 1, nextActionAt: 1 }`.

### 5.8 AuditLog (new)

Insert only. No route can change or delete it.

| Field | Note |
| --- | --- |
| at | Time |
| actorId, actorRole | Who started it. `system` for timers |
| action | e.g. `llm.session_analysis`, `alert.acknowledge`, `settings.threshold`, `plan.approve` |
| targetType, targetId | What it was about |
| provider, model | For LLM calls |
| redactions | How many PHI items were removed |
| outcome | `ok` / `error` |
| durationMs | |

No PHI. No prompt text. No LLM answer text.

### 5.9 Settings (new)

One document.

| Field | Default |
| --- | --- |
| riskThreshold | 70 |
| mediumFrom | 40 |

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
- A Mongoose helper encrypts on save and decrypts on read
  for the fields marked **enc**.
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

- `.env` has `LLM_PROVIDER`, `LLM_MODEL` and `LLM_BAA_SIGNED`.
- The worker refuses to start an LLM job if `LLM_BAA_SIGNED` is not `true`.
  The job is marked `failed` and the doctor writes the plan by hand.

### 7.6 Audit log (`lib/audit.js`)

- `audit.write({ actorId, actorRole, action, ... })`.
- Called for: every LLM call, every alert acknowledgement,
  every threshold change, every plan approval.

### 7.7 Emails

- One template per alert type. No names, no scores, no text from the chat.
- Example: "You have a new high-risk alert in Sunshine Health. Please log in."

---

## 8. Main flows

### 8.1 Booking with assessment

```
Patient                api                         MongoDB
  | GET /care/assessments/current                    |
  |------------------->| find newest, validUntil > now
  |<-- none or valid --|
  | (fills form if none)
  | POST /care/assessments {phq9[9], gad7[7]}        |
  |------------------->| score + risk in code ------>| save Assessment
  |                    | if highRisk: alerts.create(source=booking)
  |<-- totals, labels, highRisk -- (show 988 if highRisk)
  | POST /auth/book-appointment {..., assessmentId}  |
  |------------------->| check assessment is theirs and valid
  |                    | build startAt/endAt, save Booking (pending)
  |                    | notify doctor (in-app + live)
  |<-- ok -------------|
```

The booking still runs the old availability check first.
The alert is linked to the doctor chosen on the booking page.

### 8.2 Chat (`socket/index.js`)

1. The client connects with the login token in `auth.token`.
   The server checks it. A bad token is refused.
2. Each user joins a personal room `user:<id>` for alerts and notifications.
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
12. Tell the doctor "a session summary is ready" (in-app + live).
13. If the level is `high`: create an alert with `source: session`.
    It uses in-app and email only. No live pop-up.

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
       live pop-up  (only for source booking or checkin)
       in-app notification
       email job on the email.send queue
  3. record the send in alert.sends

acknowledge(alertId, user)
  only the alert's doctor, or an admin
  set status acknowledged, who, when; audit entry
  send alert:updated so other screens clear it

scheduler, every minute: find open alerts with nextActionAt <= now
  stage doctor        -> resend to doctor; stage doctor-resent; nextActionAt = created + 30 min
  stage doctor-resent -> send to every admin (live + in-app + email); stage admin;
                         nextActionAt = now + 15 min
  stage admin         -> resend to admins every 15 min until acknowledged
```

The scheduler updates each alert with a condition on the old `stage`.
So one alert cannot be sent twice in the same minute.
All timers are in MongoDB, so a restart loses nothing.

### 8.7 Scheduler jobs (`scheduler/tasks/`)

| Job | Runs | What it does |
| --- | --- | --- |
| `alertTimers` | every minute | Section 8.6 |
| `chatTimeouts` | every minute | `endChat` for bookings past `endAt` |
| `reviewDeadlines` | every 10 minutes | Analyses past `reviewDueAt` and not reviewed → `review-overdue` alert to admin |
| `taskReminders` | daily, 09:00 | One notification to each patient with open tasks |
| `checkInPrompts` | Monday, 09:00 | Ask patients with a current plan for their weekly check-in |
| `disengagement` | Monday, 10:00 | Two missed weeks in a row → `disengaged` alert to the doctor |

### 8.8 Live events from the worker and scheduler

The worker and scheduler cannot reach the browsers directly.
They publish to a RabbitMQ fanout exchange `realtime`.
Every `api` process reads it and emits to the right `user:<id>` room.

`lib/realtime.js` hides this. The same call works from any process.

### 8.9 Queues (`lib/queue.js`)

| Queue | Used for | Retry |
| --- | --- | --- |
| `analysis.session` | Session analysis jobs | 3 tries, 30 s apart, then failed |
| `email.send` | Emails | 5 tries, 60 s apart, then logged as failed |
| `realtime` (fanout) | Live events to the api | None. Lost events are fine, because in-app notifications are saved too |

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
| `GET /health` (new, no login) | Says if MongoDB and RabbitMQ are reachable |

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
| server → client | `notification:new` | Same shape as today's notifications |
| server → client | `alert:new` | `{ alertId, type, source }` (no PHI) |
| server → client | `alert:updated` | `{ alertId, status }` |

---

## 10. Client screens

New screens are TypeScript (`.tsx`) under `client/src/ts/components/`.
Old pages import them where needed. CRA 5 builds `.js` and `.tsx` together.

| Screen | Who | Where it shows |
| --- | --- | --- |
| `AssessmentForm` | patient | Inside the old `BookingPage`, before "Book Now" |
| `CrisisBanner` | patient | After a high-risk assessment or check-in |
| `AssessmentBadge` | doctor | Inside the old `DoctorAppointments` table |
| `AlertPopup` + `AlertList` | doctor, admin | In `Layout`, on every page |
| `ChatRoom` | patient, doctor | New route `/chat/:bookingId`, linked from both appointment lists |
| `ReviewPage` | doctor | New route `/doctor/reviews/:analysisId` |
| `ReviewList` | doctor | New route `/doctor/reviews` |
| `MyPlan` | patient | New route `/my-plan` |
| `CheckInForm` | patient | Inside `MyPlan` |
| `PatientProgress` | doctor | New route `/doctor/patients/:patientId` |
| `SafetyDashboard` | admin | New route `/admin/safety` |

New menu items go into the existing menus in `Layout.jsx`.
Live connection: `lib/socket.ts` opens one Socket.IO connection after login.
New notifications are added to the Redux user state, so the bell count updates.

Charts in `PatientProgress` use simple SVG lines. No chart library.

---

## 11. Speed: indexes and cache

1. Measure first. `autocannon` runs against the busiest read routes:
   `getAllApprovedDoctors`, `getDoctorById`, `user-appointments`,
   `doctor-appointments`. We write down the p95 time.
2. Add indexes:
   - Booking `{ doctorId: 1, date: 1, time: 1 }` (availability check)
   - Booking `{ userId: 1 }`, `{ status: 1, endAt: 1 }`
   - Doctor `{ status: 1 }`, `{ userId: 1 }`
3. Cache in memory (`lib/cache.js`) for 60 seconds:
   approved doctors list, and doctor by id.
   Cleared when a doctor profile or status changes.
4. Measure again. Write both numbers in `README.md`.
   We do not promise a number before we measure.

---

## 12. Running in production (no Docker, no AWS)

### 12.1 Processes with PM2

`server/ecosystem.config.cjs` lists: `api-blue` (port 8081),
`api-green` (port 8082), `worker`, `scheduler`, `scaler`.
PM2 restarts any process that crashes.

### 12.2 Settings

All settings live in `server/.env`. It is never committed.
`server/.env.example` lists every key with a fake value.

```
PORT, MONGO_URL, JWT_SECRET, DEV_MODE, FRONTEND_URL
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
3. Start or reload that color's `api` in PM2.
4. Call its `/health` until it is fine. Give up after 60 seconds.
5. Point nginx at the new color and reload nginx.
6. Reload `worker`, `scheduler` and `scaler` from the new folder.
   Queued jobs wait in RabbitMQ, so none are lost.
7. Watch `/health` for 5 minutes.
8. If it fails: point nginx back to the old color, reload the old
   worker and scheduler, and print what went wrong.

The old color stays running until the next release, so rollback is instant.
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

---

## 14. Risks

| Risk | What we do |
| --- | --- |
| The LLM returns bad JSON | Check with `zod`. Retry. Then manual path. |
| PHI slips through | Two-pass removal, test set, audit count. |
| An alert is lost | Saved first. Timers in MongoDB. Admin backup. |
| Encryption key lost | Old data cannot be read. Keep a backup of the key outside the server. |
| Time zone mistakes | Store UTC. Show local time in the browser. A full fix is out of scope. |
| Two schedulers running | PM2 runs exactly one. Updates use conditions, so double runs do no harm. |
