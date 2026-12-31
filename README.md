# Sunshine Health

Sunshine Health is a doctor appointment app with AI-assisted mental health
care. Patients book visits and chat with their doctor. After the chat, an AI
drafts a summary and a care plan. The doctor checks and approves it before
the patient sees anything.

The AI only drafts. Scores and safety rules are plain code, and a doctor
approves every result.

![A doctor reviews the AI draft: summary, plan, risk score and the approve button](client/src/Assets/screenshot.png)

*The doctor's review screen. The AI drafted the summary and plan after the chat.
The doctor edits it, marks the risk level right or wrong, and approves it.
The patient and doctor are demo data.*

The full rules are in [`spec/spec.md`](spec/spec.md). The design is in
[`spec/design.md`](spec/design.md).

## Features

### For visitors

- A public landing page at `/` explains the service, with screens of the
  app and the 988 crisis line. It works on a phone, with its own menu.

### For patients

- Sign up and log in with an email and password, or with a Google (Gmail)
  or Microsoft (Outlook) account. The buttons show only when their keys
  are set (see "Sign in with Google or Microsoft" below).
- Book a visit with an approved doctor.
- Answer two short questionnaires when booking: PHQ-9 (mood) and GAD-7
  (worry). The answers count for 14 days.
- See the crisis line (988) at once if the answers show high risk.
- Chat with the doctor during the booked time. The chat opens only when
  both people are there.
- See the care plan after the doctor approves it. Tick off daily tasks.
- Do a short check-in each week: mood (1 to 5) and the self-harm question.
- After a referral to another doctor, pick the date and time, then
  confirm it. The new doctor then sees the request.

### For doctors

- Apply to be a doctor with an NPI and a state license. The NPI is checked
  with the public NPI Registry. The admin approves.
- Enter a new license expiry date after renewing. Patients cannot book a
  doctor whose license has expired.
- See each booking with its scores and a red "High risk" tag when needed.
  Accept or reject it.
- Chat with the patient, then click "Finish".
- Review the AI draft: edit the summary and plan, mark the risk level right
  or wrong, then approve. If the AI fails, write it by hand.
- Get alerts for high-risk patients and acknowledge them.
- See each patient's score trends, moods and finished tasks.
- Book a follow-up visit with a date and time, or refer the patient to
  another doctor. On a referral, the patient picks the time.

### For admins

- Approve doctor applications. See each doctor's NPI check result, check
  it again, and open the NPI Registry page. Get a warning 30 days before a
  doctor's license expires.
- See all users and doctors.
- Safety dashboard: open alerts, late reviews, the audit log and the
  doctors' right/wrong marks.
- Change the risk threshold. The question 9 (self-harm) rule is locked and
  can never be turned off.
- Act as the backup when a doctor does not acknowledge an alert.

### Safety and privacy

- Sensitive data (answers, chat messages, summaries, plans) is encrypted in
  the database.
- Names, emails and phone numbers are removed before anything goes to the AI.
- Every AI call and every sensitive action is written to an audit log.
- Alert emails never hold patient details. They only say "please log in".

## How it is built

| Part | What it uses |
| --- | --- |
| `client/` | React (Create React App), Ant Design, Redux. JavaScript. |
| `server/` | Node.js, Express, Socket.IO (chat only). JavaScript (ES modules). |
| Database | PostgreSQL on Supabase, used through Prisma. |
| Background work | RabbitMQ (a message queue), with a separate worker process. |
| AI | OpenRouter (development only, see below). |
| Email | Any SMTP server. |

The app runs as two processes, both started by hand:

1. **The server.** It answers the website, runs the chat, and checks the
   timers every minute (chat end, alerts, late reviews, reminders).
2. **The worker.** It takes jobs from RabbitMQ: the AI summary after each
   chat, and alert emails. Slow work happens here, so the website stays fast.

**About the AI provider.** OpenRouter has not signed a HIPAA agreement (BAA).
So in development it may only get fake data. Outside development, the worker
refuses to call it unless `LLM_BAA_SIGNED=true` is set. Only set that with a
real signed agreement.

## Setup

### What you need

- Node.js 22.18 or newer (we use Node 24).
- A Supabase project (only its PostgreSQL database is used). Use a
  development project, not production.
- A RabbitMQ service, for example CloudAMQP.
- For the AI summary: an OpenRouter API key.
- For alert emails: an SMTP server. For testing, use a test inbox such as
  Mailtrap, so nothing reaches real people.

### 1. Get the code

```bash
git clone https://github.com/gwawill/Sunshine-Health.git
cd Sunshine-Health
```

### 2. The server

```bash
cd server
npm install
```

Copy `server/.env.example` to `server/.env` and fill it in. The keys are
explained in the next section.

Make the database tables and the first admin account:

```bash
npm run db:setup
```

This runs the migrations, then creates the admin from `ADMIN_EMAIL` and
`ADMIN_PASSWORD`. You can run `npm run db:seed` again later; it does not
change an existing admin's password.

Migrations use Supabase's port 5432. If that port is blocked on your
network, you get error P1001. Try another network, or set `DIRECT_URL`.

Start the server:

```bash
npm start            # or: npm run server  (restarts on file changes)
```

Check it works: open <http://localhost:8080/api/v1/health>. It should say
the database is `up`.

### 3. The worker

In a second terminal:

```bash
cd server
npm run worker
```

Without the worker, chats still end, but no AI summary is made and no alert
emails are sent. The jobs wait in RabbitMQ until the worker starts.

### 4. The website

```bash
cd client
npm install
```

Make `client/.env` with the server's address:

```bash
REACT_APP_BASE_URL=http://localhost:8080/api/v1
```

Start it:

```bash
npm start
```

It opens on <http://localhost:3000>. Log in with the admin account, or
register a new user.

## The `.env` keys (server)

`server/.env.example` has every key with notes. In short:

### Needed

| Key | What it is |
| --- | --- |
| `DATABASE_URL` | Supabase "Transaction pooler" address (port 6543). |
| `JWT_SECRET` | A long random text. Signs the login tokens. |
| `SESSION_TOKEN_MINUTES` | Optional. How long a login token works (default 30, from 5 to 240). Active users get a new one. |
| `SESSION_IDLE_MINUTES` | Optional. The website logs out after this many minutes with no activity (default 15, from 1 to 120). Never longer than the token time. |
| `DATA_ENCRYPTION_KEY` | 32 random bytes in base64. Encrypts sensitive fields. Keep a backup: without it, the data cannot be read. |
| `RABBITMQ_URL` | The RabbitMQ address (`amqps://...`). |

Make an encryption key with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

The server and the worker stop at start-up with a clear message if a needed
key is missing.

### AI (worker)

| Key | What it is |
| --- | --- |
| `OPENROUTER_API_KEY` | Your OpenRouter key. |
| `OPENROUTER_MODEL` | The model name, for example `anthropic/claude-haiku-5.5`. |
| `OPENROUTER_BASE_URL` | Default `https://openrouter.ai/api/v1`. |
| `LLM_BAA_SIGNED` | `true` only with a real signed BAA. Default `false`. |
| `LLM_ZDR` | Use only providers that keep no data. Default `true`. |
| `LLM_TIMEOUT_MS` | How long to wait for the AI. Default 60000 (60 s). |

### Email (worker)

`SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_USER`, `SMTP_PASS`,
`SMTP_SECURE` (`true` only for port 465) and `MAIL_FROM`.
Without `SMTP_HOST`, emails fail but in-app alerts still work.

### First admin

`ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD`, used by `db:setup` and
`db:seed`. Leave `ADMIN_EMAIL` empty to skip.

### Optional

| Key | Default | What it does |
| --- | --- | --- |
| `PORT` | 8080 | The server's port. |
| `NODE_ENV` | | `development` allows the AI without a BAA (fake data only). |
| `DEV_MODE` | | Only shown in the start-up message. |
| `FRONTEND_URL` | `http://localhost:3000` | The website's address. Only this site may open the chat connection. Sign-in with Google or Microsoft returns here. |
| `PUBLIC_API_URL` | `http://localhost:PORT` | The server's own public address, without `/api/v1`. Google and Microsoft send people back to it. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | Turn on sign-in with Google. See below. |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | | Turn on sign-in with Microsoft. See below. |
| `DIRECT_URL` | port 5432 | A different database address for migrations. |
| `DATABASE_CA_CERT` | | Path to Supabase's SSL certificate, to check the database is real. |
| `DATABASE_APP_NAME` | `sunshine-health` | The name shown in the database's connection list. |
| `APPOINTMENT_MINUTES` | 60 | How long a visit lasts. |
| `TIMER_INTERVAL_MS` | 60000 | How often the server checks its timers. |
| `ALERT_RESEND_MINUTES` | 15 | Not acknowledged: send the alert to the doctor again. |
| `ALERT_ADMIN_MINUTES` | 30 | Still not acknowledged: alert every admin. |
| `ALERT_ADMIN_REPEAT_MINUTES` | 15 | Then remind the admins this often. |
| `WORKER_PREFETCH` | 1 | How many jobs the worker takes at once. |
| `QUEUE_PREFIX` | | A prefix for queue names, to keep test runs apart. |
| `NPI_REGISTRY_URL` | `https://npiregistry.cms.hhs.gov/api/` | Where NPIs are checked. The tests use a fake one. |

### Sign in with Google or Microsoft

Optional. A provider is on only when both of its keys are set. Without
them, the server still starts, and login with a password works as before.

The return address below uses the local server. For a live server, use
`PUBLIC_API_URL` in its place, and add that address too.

**Google** (Gmail accounts)

1. Open Google Cloud Console and make a project (or pick one).
2. Go to Google Auth Platform (APIs & Services > OAuth consent screen).
   Fill in the app name and support email. Audience: External.
   Scopes: `openid`, `email` and `profile` only.
3. Go to Clients > Create client. Type: Web application.
4. Authorized redirect URI:
   `http://localhost:8080/api/v1/auth/oauth/google/callback`
5. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`.
6. While the app is in "Testing", only the test users you add can sign in.

**Microsoft** (Outlook, Hotmail, and work or school accounts)

1. Open the Microsoft Entra admin center > App registrations >
   New registration.
2. Supported account types: "Accounts in any organizational directory and
   personal Microsoft accounts".
3. Redirect URI: platform Web,
   `http://localhost:8080/api/v1/auth/oauth/microsoft/callback`
4. Copy the Application (client) ID into `MICROSOFT_CLIENT_ID`.
5. Certificates & secrets > New client secret. Copy its **Value** (not the
   Secret ID) into `MICROSOFT_CLIENT_SECRET`. It expires: note the date.
6. Token configuration > Add optional claim > ID: tick `email` and
   `xms_edov`. Without `xms_edov`, work and school accounts are refused,
   because we cannot tell that their email was checked. Personal
   accounts work either way.

The rules: only an email that Google or Microsoft checked is accepted. A
new email becomes a patient with no password. A known email signs in to
that account. The admin can never sign in this way (spec B18).

### Website (`client/.env`)

| Key | What it is |
| --- | --- |
| `REACT_APP_BASE_URL` | The server's API address, for example `http://localhost:8080/api/v1`. |
| `REACT_APP_DEMO_CONTENT` | Optional. `true` shows made-up demo content on the landing page: prices, insurance and access times, patient reviews, numbers and the "HIPAA compliant" claim. **Before launch:** leave it off, and replace or delete the demo part of `client/src/Pages/landing/landingContent.js`. The 988 crisis line always shows. Read at build time, so restart `npm start` after changing it. |

## Tests

Server tests (no database or network needed):

```bash
cd server
npm test
```

Browser tests with Cypress:

```bash
cd client
npm run e2e                 # add "-- --no-build" to skip the website build
```

This builds the website and starts a fake AI, the server, the worker and a
web server on ports 8090 to 8092. Then it runs every test in a hidden
browser. It needs `server/.env` (it uses that database and RabbitMQ). It
only touches its own test users (`e2e-...@test.local`) and deletes them
before and after each run. No real AI call or email is made.

On a new computer, newer npm versions may skip downloading the Cypress app.
If Cypress says it is missing, run `npx cypress install` once.

## Speed

These are real runs from task T22, on 2026-12-27. They are not a promise
for production.

How: `autocannon`, 5 connections for 20 seconds per route, against a local
server. The database is the Supabase development project in US East, far
from the test PC, so each database call costs about 0.32 s. The test data
was one doctor with 10 bookings. "p95" means 95 of 100 requests were
faster than this.

| Route | DB calls per request, before → after | p95 before | p95 after |
| --- | --- | --- | --- |
| `GET /auth/getAllApprovedDoctors` | 1 → 0 (cached) | 343 ms | 1 ms |
| `POST /doctor/getDoctorById` | 1 → 0 (cached) | 339 ms | 2 ms |
| `GET /auth/user-appointments` | 4 → 1 | 1924 ms | 754 ms |
| `GET /doctor/doctor-appointments` | 6 → 2 | 2854 ms | 1070 ms |

What changed:

- `lib/cache.js` keeps the approved doctors list and each doctor for
  60 seconds. Any change to a doctor clears it at once (in that process).
- Prisma's `relationJoins` loads a booking with its doctor, patient and
  scores in one query, instead of one query each.
- The doctor's list finds bookings through the doctor's user id, so it no
  longer looks up the doctor first.
- Indexes: `EXPLAIN ANALYZE` showed every query already has the index it
  needs (added in earlier tasks). The tables are tiny in development, so
  the time is all network. No new index was added.

Most of the remaining time is the trip to the faraway database (about
0.32 s per call).


## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE)
file.

## Thanks to

- [React](https://react.dev/), [Ant Design](https://ant.design/) and
  [Redux](https://redux.js.org/)
- [Node.js](https://nodejs.org/), [Express](https://expressjs.com/) and
  [Socket.IO](https://socket.io/)
- [Prisma](https://www.prisma.io/), [PostgreSQL](https://www.postgresql.org/)
  and [Supabase](https://supabase.com/)
- [RabbitMQ](https://www.rabbitmq.com/)
